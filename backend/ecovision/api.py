"""HTTP API. Every response is derived from the bundled dataset or a live source."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import requests
from flask import Blueprint, Response, jsonify, request

from . import config
from . import exports, insights, live, models
from .data import INDICATORS, PROVENANCE, get_dataset

bp = Blueprint("api", __name__, url_prefix="/api")

MAX_INDICATORS = 4


def _error(message: str, status: int = 400, field: str | None = None, **extra: Any):
    payload = {"error": message, "field": field, "status": status}
    payload.update(extra)
    return jsonify(payload), status


def _as_int(raw: str | None, field: str, default=None, minimum=None, maximum=None):
    if raw is None or raw == "":
        return default
    try:
        value = int(float(raw))
    except (TypeError, ValueError):
        raise ValueError(f"{field} must be a whole number")
    if minimum is not None and value < minimum:
        raise ValueError(f"{field} must be at least {minimum}")
    if maximum is not None and value > maximum:
        raise ValueError(f"{field} must be at most {maximum}")
    return value


def _indicator_list(raw_values: list[str] | None, field: str = "indicators") -> list[str]:
    keys: list[str] = []
    for chunk in raw_values or []:
        for piece in str(chunk).split(","):
            piece = piece.strip()
            if piece and piece not in keys:
                keys.append(piece)
    if not keys:
        raise ValueError(f"At least one {field} is required")
    unknown = [k for k in keys if k not in INDICATORS]
    if unknown:
        raise ValueError(f"Unknown indicator(s): {', '.join(unknown)}")
    if len(keys) > MAX_INDICATORS:
        raise ValueError(f"At most {MAX_INDICATORS} indicators can be requested at once")
    return keys


def _country(raw: str | None, required: bool = True) -> str | None:
    dataset = get_dataset()
    if not raw:
        if required:
            raise ValueError("country is required")
        return None
    canonical = dataset.resolve_country(raw)
    if canonical is None:
        raise ValueError(f"Unknown country '{raw}'")
    return canonical


@bp.get("/health")
def health():
    dataset = get_dataset()
    return jsonify(
        {
            "status": "ok",
            "service": "ecovision-api",
            "version": config.APP_VERSION,
            "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "dataset": {
                "rows": int(len(dataset.frame)),
                "countries": len(dataset.countries),
                "years": {"min": dataset.years[0], "max": dataset.years[-1]},
            },
            "ai_configured": bool(config.GEMINI_API_KEY),
        }
    )


@bp.get("/meta")
def meta():
    dataset = get_dataset()
    payload = dataset.meta()
    payload["dataset"]["provenance"] = PROVENANCE
    payload["dataset"]["quality"] = dataset.quality()
    payload["models"] = models.available_models()
    payload["model_requirements"] = {
        "min_observations": models.MIN_OBSERVATIONS,
        "max_horizon": models.MAX_HORIZON,
        "note": "A series with fewer observations than this is refused rather than fitted.",
    }
    payload["ai"] = {
        "configured": bool(config.GEMINI_API_KEY),
        "model": config.GEMINI_MODEL if config.GEMINI_API_KEY else None,
        "note": None
        if config.GEMINI_API_KEY
        else "No GEMINI_API_KEY is set on this deployment, so AI-written narrative is unavailable. Computed insights still work.",
    }
    payload["live"] = {
        "provider": live.SOURCE["provider"],
        "dataset": live.SOURCE["dataset"],
        "url": live.SOURCE["url"],
        "note": live.SOURCE["note"],
        "endpoint": "/api/live/air-quality",
    }
    payload["rate_limit"] = {
        "per_minute": config.RATE_LIMIT_PER_MINUTE,
        "write_per_minute": config.RATE_LIMIT_WRITE_PER_MINUTE,
        "scope": "per client address, per API instance",
        "note": (
            "Counters live in the API process: they reset when the service deploys and are not "
            "shared between instances, so this is a real limit for one instance rather than a "
            "global quota. Refused requests get HTTP 429 with Retry-After."
        ),
    }
    payload["api_version"] = config.APP_VERSION
    return jsonify(payload)


@bp.get("/series")
def series():
    country = _country(request.args.get("country"))
    indicators = _indicator_list(request.args.getlist("indicator") or request.args.getlist("indicators"))
    start = _as_int(request.args.get("start"), "start", minimum=1900, maximum=2100)
    end = _as_int(request.args.get("end"), "end", minimum=1900, maximum=2100)
    if start and end and start > end:
        raise ValueError("start must be before end")
    payload = get_dataset().series(country, indicators, start, end)
    if payload is None:
        raise ValueError(f"Unknown country '{country}'")
    payload["provenance"] = PROVENANCE
    payload["requested"] = {"start": start, "end": end, "indicators": indicators}
    return jsonify(payload)


@bp.get("/country/<path:name>")
def country_detail(name: str):
    """One country's full record: every indicator with its coverage and gaps."""
    start = _as_int(request.args.get("start"), "start", minimum=1900, maximum=2100)
    end = _as_int(request.args.get("end"), "end", minimum=1900, maximum=2100)
    if start and end and start > end:
        raise ValueError("start must be before end")
    payload = get_dataset().country_profile(name, start, end)
    if payload is None:
        raise ValueError(f"Unknown country '{name}'")
    payload["requested"] = {"start": start, "end": end}
    return jsonify(payload)


@bp.get("/global")
def global_snapshot():
    indicator = _indicator_list(request.args.getlist("indicator") or request.args.getlist("indicators"))[0]
    year = _as_int(request.args.get("year"), "year", default=get_dataset().years[-1], minimum=1900, maximum=2100)
    dataset = get_dataset()
    if year not in dataset.years:
        raise ValueError(f"{year} is outside the dataset years {dataset.years[0]}-{dataset.years[-1]}")
    payload = dataset.snapshot(indicator, year)
    payload["provenance"] = PROVENANCE
    return jsonify(payload)


@bp.get("/rank")
def rank():
    indicator = _indicator_list(request.args.getlist("indicator") or request.args.getlist("indicators"))[0]
    year = _as_int(request.args.get("year"), "year", default=get_dataset().years[-1], minimum=1900, maximum=2100)
    limit = _as_int(request.args.get("limit"), "limit", default=15, minimum=3, maximum=50)
    order = (request.args.get("order") or "desc").lower()
    if order not in ("asc", "desc"):
        raise ValueError("order must be asc or desc")
    continent = request.args.get("continent") or None
    return jsonify(get_dataset().rank(indicator, year, continent, limit, order))


@bp.post("/analyze")
def analyze():
    body = request.get_json(silent=True) or {}
    country = _country(body.get("country"))
    indicators = _indicator_list(body.get("indicators") or ([body["indicator"]] if body.get("indicator") else []))
    algorithm = (body.get("algorithm") or "polynomial_reg").strip()
    horizon = _as_int(body.get("horizon"), "horizon", default=models.DEFAULT_HORIZON, minimum=1, maximum=models.MAX_HORIZON)
    holdout = _as_int(body.get("holdout"), "holdout", default=None, minimum=2, maximum=10)

    results, errors = [], []
    for indicator in indicators:
        try:
            results.append(models.analyze(country, indicator, algorithm, horizon, holdout))
        except models.ModelError as exc:
            errors.append({"indicator": indicator, "error": str(exc)})
    if not results:
        return _error("; ".join(e["error"] for e in errors) or "Nothing to analyse", 400, "indicators", failures=errors)
    return jsonify(
        {
            "country": country,
            "algorithm": algorithm,
            "algorithm_label": models.MODEL_REGISTRY[algorithm]["label"],
            "horizon": horizon,
            "results": results,
            "failures": errors,
            "provenance": PROVENANCE,
        }
    )


@bp.post("/insights")
def computed_insights():
    body = request.get_json(silent=True) or {}
    country = _country(body.get("country"))
    indicators = _indicator_list(body.get("indicators") or [])
    start = _as_int(body.get("start"), "start", minimum=1900, maximum=2100)
    end = _as_int(body.get("end"), "end", minimum=1900, maximum=2100)
    payload = get_dataset().series(country, indicators, start, end)
    labels = {i["key"]: i["label"] for i in get_dataset().meta()["indicators"]}
    described = []
    for key in indicators:
        described.append(
            {
                "indicator": key,
                "label": labels.get(key, key),
                **insights.describe(payload["years"], payload["series"][key], labels.get(key, key)),
            }
        )
    return jsonify({"country": country, "range": {"start": start, "end": end}, "insights": described})


AI_PROMPT = """You are writing a short analytical note for a data dashboard.

Rules:
- Use only the numbers given below. Do not introduce outside figures, forecasts or claims.
- Do not claim causation. Say what moved and by how much.
- 3 short paragraphs, plain prose, no markdown headings, no bullet symbols.
- End with one sentence naming what the data cannot tell you.

Country: {country}
Dataset coverage: {coverage}
Series: {series_block}

Computed summary:
{summary_block}
"""


def _ai_prompt(country: str, indicators: list[str], payload: dict[str, Any], described: list[dict[str, Any]]) -> str:
    labels = {i["key"]: i["label"] for i in get_dataset().meta()["indicators"]}
    series_block = []
    for key in indicators:
        values = payload["series"][key]
        pairs = [(y, v) for y, v in zip(payload["years"], values) if v is not None]
        if not pairs:
            series_block.append(f"- {labels.get(key, key)}: no observations in range")
            continue
        sampled = pairs if len(pairs) <= 12 else pairs[:6] + pairs[-6:]
        rendered = ", ".join(f"{y}: {v:g}" for y, v in sampled)
        series_block.append(f"- {labels.get(key, key)}: {rendered}")
    summary_block = "\n".join(f"- {d['summary']}" for d in described) or "- none"
    return AI_PROMPT.format(
        country=country,
        coverage=PROVENANCE["coverage"],
        series_block="\n".join(series_block),
        summary_block=summary_block,
    )


@bp.post("/ai-summary")
def ai_summary():
    if not config.GEMINI_API_KEY:
        return _error(
            "AI narrative is not configured on this deployment (GEMINI_API_KEY is not set).",
            503,
            "GEMINI_API_KEY",
            configured=False,
        )
    body = request.get_json(silent=True) or {}
    country = _country(body.get("country"))
    indicators = _indicator_list(body.get("indicators") or [])
    start = _as_int(body.get("start"), "start", minimum=1900, maximum=2100)
    end = _as_int(body.get("end"), "end", minimum=1900, maximum=2100)
    payload = get_dataset().series(country, indicators, start, end)
    labels = {i["key"]: i["label"] for i in get_dataset().meta()["indicators"]}
    described = [insights.describe(payload["years"], payload["series"][k], labels.get(k, k)) for k in indicators]
    prompt = _ai_prompt(country, indicators, payload, described)

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    try:
        response = requests.post(
            url,
            params={"key": config.GEMINI_API_KEY},
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 800},
            },
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
    except requests.RequestException as exc:
        return _error(f"Gemini request failed ({exc.__class__.__name__}).", 502, "GEMINI_API_KEY", configured=True)
    except ValueError:
        return _error("Gemini returned a response that was not JSON.", 502, "GEMINI_API_KEY", configured=True)

    candidates = data.get("candidates") or []
    parts = (candidates[0].get("content", {}).get("parts") if candidates else None) or []
    text = "".join(part.get("text", "") for part in parts).strip()
    if not text:
        return _error("Gemini returned no text for this request.", 502, "GEMINI_API_KEY", configured=True)

    return jsonify(
        {
            "configured": True,
            "model": config.GEMINI_MODEL,
            "text": text,
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "provenance": PROVENANCE,
            "disclosure": "Generated by a language model from the numbers in this request only.",
        }
    )


MAX_COMPARE_COUNTRIES = 4


@bp.get("/compare")
def compare():
    indicator = _indicator_list(request.args.getlist("indicator"))[0]
    countries = request.args.getlist("country")
    if not countries:
        raise ValueError("At least two countries are required to compare")
    if len(countries) < 2:
        raise ValueError("At least two countries are required to compare")
    if len(countries) > MAX_COMPARE_COUNTRIES:
        raise ValueError(f"At most {MAX_COMPARE_COUNTRIES} countries can be compared at once")
    seen: list[str] = []
    for name in countries:
        canonical = _country(name)
        if canonical not in seen:
            seen.append(canonical)
    start = _as_int(request.args.get("start"), "start", minimum=1900, maximum=2100)
    end = _as_int(request.args.get("end"), "end", minimum=1900, maximum=2100)
    if start and end and start > end:
        raise ValueError("start must be before end")
    payload = get_dataset().compare(indicator, seen, start, end)
    payload["provenance"] = PROVENANCE
    payload["requested"] = {"start": start, "end": end, "indicator": indicator, "countries": seen}
    return jsonify(payload)


@bp.get("/export/compare")
def export_compare():
    indicator = _indicator_list(request.args.getlist("indicator"))[0]
    countries = request.args.getlist("country")
    if len(countries) < 2:
        raise ValueError("At least two countries are required to compare")
    if len(countries) > MAX_COMPARE_COUNTRIES:
        raise ValueError(f"At most {MAX_COMPARE_COUNTRIES} countries can be compared at once")
    start = _as_int(request.args.get("start"), "start", minimum=1900, maximum=2100)
    end = _as_int(request.args.get("end"), "end", minimum=1900, maximum=2100)
    data, filename = exports.compare_csv_bytes(indicator, countries, start, end)
    return _download(data, "text/csv", filename)


@bp.get("/live/air-quality")
def live_air_quality():
    country = _country(request.args.get("country"))
    try:
        return jsonify(live.air_quality(country))
    except live.LiveDataError as exc:
        # The provider is a third party with its own daily cap. A visitor must
        # never see a 502 because somebody else's quota ran out: answer 200 with
        # an explicit "no live reading" and the provider's own reason, and let
        # the panel show that instead of an error state.
        return jsonify(
            {
                "country": country,
                "available": False,
                "reason": str(exc),
                "source": live.SOURCE,
                "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
        )


def _export_args():
    country = _country(request.args.get("country"))
    indicators = _indicator_list(request.args.getlist("indicators") or request.args.getlist("indicator"))
    start = _as_int(request.args.get("start"), "start", minimum=1900, maximum=2100)
    end = _as_int(request.args.get("end"), "end", minimum=1900, maximum=2100)
    return country, indicators, start, end


def _download(data: bytes, mimetype: str, filename: str) -> Response:
    response = Response(data, mimetype=mimetype)
    response.headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    response.headers["Cache-Control"] = "no-store"
    return response


@bp.get("/export/csv")
def export_csv():
    country, indicators, start, end = _export_args()
    data, filename = exports.csv_bytes(country, indicators, start, end)
    return _download(data, "text/csv", filename)


@bp.get("/export/png")
def export_png():
    country, indicators, start, end = _export_args()
    data, filename = exports.png_bytes(country, indicators[0], start, end)
    return _download(data, "image/png", filename)


@bp.get("/export/pdf")
def export_pdf():
    country, indicators, start, end = _export_args()
    series = get_dataset().series(country, indicators, start, end)
    payload: dict[str, Any] = {"country": country, "indicators": indicators, "series": series}
    algorithm = (request.args.get("algorithm") or "").strip()
    if algorithm and algorithm in models.MODEL_REGISTRY:
        try:
            payload["model"] = models.analyze(country, indicators[0], algorithm, horizon=models.DEFAULT_HORIZON)
        except models.ModelError:
            payload["model"] = None
    data, filename = exports.pdf_bytes(payload)
    return _download(data, "application/pdf", filename)


@bp.get("/export/json")
def export_json():
    country, indicators, start, end = _export_args()
    dataset = get_dataset()
    series = dataset.series(country, indicators, start, end)
    labels = {i["key"]: i["label"] for i in dataset.meta()["indicators"]}
    described = [insights.describe(series["years"], series["series"][k], labels.get(k, k)) for k in indicators]
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "country": country,
        "indicators": indicators,
        "series": series,
        "computed_insights": described,
        "provenance": PROVENANCE,
    }
    body = Response(__import__("json").dumps(payload, indent=2), mimetype="application/json")
    body.headers["Content-Disposition"] = f'attachment; filename="ecovision_{country.replace(" ", "_")}.json"'
    return body
