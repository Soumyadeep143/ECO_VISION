"""Live environmental data from Open-Meteo (no API key required).

The bundled dataset stops at 2018, so nothing in it is "current". This module
is the only place the dashboard reads present-day environmental values, and it
always reports where they came from and when they were measured.
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

from . import config

GEOCODE_URL = config.LIVE_GEOCODE_URL
AIR_QUALITY_URL = config.LIVE_AIR_QUALITY_URL

CURRENT_FIELDS = [
    "european_aqi",
    "us_aqi",
    "pm2_5",
    "pm10",
    "nitrogen_dioxide",
    "sulphur_dioxide",
    "ozone",
    "carbon_monoxide",
]

SOURCE = {
    "provider": "Open-Meteo",
    "dataset": "CAMS European and global air-quality models, served by Open-Meteo",
    "url": "https://open-meteo.com/en/docs/air-quality-api",
    "note": "Live model output, refreshed upstream each hour. Not a ground-station measurement.",
}

_CACHE: dict[str, tuple[float, Any]] = {}

# The last payload that upstream actually returned, per country, kept past the
# cache expiry. A free shared egress IP can exhaust the provider's daily quota
# through no fault of ours; a panel showing slightly old data with its
# timestamp is better than an empty panel, as long as it says it is stale.
_LAST_GOOD: dict[str, dict[str, Any]] = {}
_GEO_LAST_GOOD: dict[str, dict[str, Any]] = {}
_LOADED = False


def _load_persisted() -> None:
    """Seed the last-good caches from disk, once per process.

    A host that restarts the process, or spins it down when idle, starts with
    empty dictionaries and therefore with nothing to fall back on. The previous
    reading is worth more than a 502 as long as it is labelled with its age.
    """
    global _LOADED
    if _LOADED:
        return
    _LOADED = True
    try:
        raw = json.loads(Path(config.LIVE_CACHE_FILE).read_text())
    except (OSError, ValueError):
        return
    for key, value in (raw.get("air_quality") or {}).items():
        if isinstance(value, dict):
            _LAST_GOOD[key] = value
    for key, value in (raw.get("geocode") or {}).items():
        if isinstance(value, dict):
            _GEO_LAST_GOOD[key] = value


def _persist() -> None:
    payload = {"air_quality": _LAST_GOOD, "geocode": _GEO_LAST_GOOD}
    path = Path(config.LIVE_CACHE_FILE)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload))
        tmp.replace(path)
    except OSError:
        # A read-only or missing disk must not take the endpoint down.
        pass


def _age_seconds(value: dict[str, Any]) -> int | None:
    fetched = value.get("fetched_at")
    if not fetched:
        return None
    try:
        stamp = datetime.fromisoformat(fetched)
    except ValueError:
        return None
    return max(0, int((datetime.now(timezone.utc) - stamp).total_seconds()))


class LiveDataError(RuntimeError):
    pass


class LiveQuotaError(LiveDataError):
    """The provider refused us for quota or rate reasons, not because we asked wrong."""


def _cache_get(key: str):
    entry = _CACHE.get(key)
    if not entry:
        return None
    expires, value = entry
    if expires < time.time():
        _CACHE.pop(key, None)
        return None
    return value


def _cache_set(key: str, value: Any) -> None:
    _CACHE[key] = (time.time() + config.LIVE_CACHE_TTL_SECONDS, value)


def _get(url: str, params: dict[str, Any]) -> dict[str, Any]:
    host = url.split("/")[2]
    try:
        response = requests.get(url, params=params, timeout=config.LIVE_HTTP_TIMEOUT)
    except requests.RequestException as exc:  # DNS, connect, timeout
        raise LiveDataError(f"Could not reach {host}: {exc.__class__.__name__}") from exc
    status = getattr(response, "status_code", 200)
    if status >= 400:
        # The status is the diagnosis: 429 means throttled, 403 refused, 400 our
        # parameters are wrong. Say which, and quote the provider's own reason
        # rather than a generic class name.
        raw = str(getattr(response, "text", "") or "").strip()
        reason = ""
        try:
            parsed = json.loads(raw)
            reason = str(parsed.get("reason") or parsed.get("error") or "").strip()
        except ValueError:
            reason = raw.replace("\n", " ")[:160]
        detail = f" ({reason})" if reason else ""
        error = LiveQuotaError if status == 429 else LiveDataError
        raise error(f"{host} returned HTTP {status}{detail}")
    try:
        return response.json()
    except ValueError as exc:
        raise LiveDataError(f"{host} returned a response that was not JSON") from exc


def geocode_country(country: str) -> dict[str, Any]:
    _load_persisted()
    key = f"geo:{country.lower()}"
    cached = _cache_get(key)
    if cached:
        return cached
    try:
        return _geocode_uncached(country)
    except LiveDataError:
        previous = _GEO_LAST_GOOD.get(key)
        if previous is None:
            raise
        return previous


def _geocode_uncached(country: str) -> dict[str, Any]:
    payload = _get(GEOCODE_URL, {"name": country, "count": 10, "language": "en", "format": "json"})
    results = payload.get("results") or []
    if not results:
        raise LiveDataError(f"No coordinates found for '{country}'")

    wanted = country.strip().lower()
    exact = [r for r in results if str(r.get("name", "")).strip().lower() == wanted]
    pool = exact or results
    # Prefer a country-level feature so "India" resolves to the country, not a town called India.
    country_level = [r for r in pool if str(r.get("feature_code", "")).startswith("PCL")]
    chosen = (country_level or pool)[0]

    location = {
        "name": chosen.get("name"),
        "country": chosen.get("country"),
        "country_code": chosen.get("country_code"),
        "latitude": chosen.get("latitude"),
        "longitude": chosen.get("longitude"),
        "timezone": chosen.get("timezone"),
        "feature_code": chosen.get("feature_code"),
        "population": chosen.get("population"),
    }
    _cache_set(f"geo:{country.lower()}", location)
    _GEO_LAST_GOOD[f"geo:{country.lower()}"] = location
    _persist()
    return location


def air_quality(country: str) -> dict[str, Any]:
    _load_persisted()
    key = f"aq:{country.lower()}"
    cached = _cache_get(key)
    if cached:
        return {**cached, "cached": True}

    try:
        result = _fetch_air_quality(country)
    except LiveDataError as exc:
        stale = _LAST_GOOD.get(key)
        if stale is None:
            raise
        return {
            **stale,
            "cached": True,
            "stale": True,
            "stale_reason": str(exc),
            "age_seconds": _age_seconds(stale),
        }

    _cache_set(key, result)
    _LAST_GOOD[key] = result
    _persist()
    return result


def _fetch_air_quality(country: str) -> dict[str, Any]:
    location = geocode_country(country)
    payload = _get(
        AIR_QUALITY_URL,
        {
            "latitude": location["latitude"],
            "longitude": location["longitude"],
            "current": ",".join(CURRENT_FIELDS),
            "timezone": "auto",
        },
    )
    current = payload.get("current") or {}
    if not current:
        raise LiveDataError("Upstream returned no current air-quality values")

    readings = {field: current.get(field) for field in CURRENT_FIELDS}
    if all(value is None for value in readings.values()):
        raise LiveDataError("Upstream returned no usable air-quality values for this location")

    result = {
        "country": country,
        "location": location,
        "current": readings,
        "units": payload.get("current_units") or {},
        "observed_at": current.get("time"),
        "observed_at_unit": payload.get("timezone_abbreviation"),
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": SOURCE,
        "cached": False,
        "stale": False,
    }
    return result
