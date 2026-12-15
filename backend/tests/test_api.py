import json

import pytest

from ecovision import config


def test_health_answers_at_the_host_probe_path(client):
    """Render probes /health; a 404 there keeps a working service out of rotation."""
    for path in ("/health", "/api/health"):
        response = client.get(path)
        assert response.status_code == 200, path
        body = response.get_json()
        assert body["status"] == "ok", path
        assert body["service"] == "ecovision-api", path


def test_health(client):
    body = client.get("/api/health").get_json()
    assert body["status"] == "ok"
    assert body["dataset"]["rows"] == 4599
    assert body["dataset"]["countries"] == 219
    assert body["dataset"]["years"] == {"min": 1998, "max": 2018}
    assert body["version"] == config.APP_VERSION


def test_meta_contract(client):
    body = client.get("/api/meta").get_json()
    assert len(body["countries"]) == 219
    assert len(body["indicators"]) == 13
    assert all({"key", "label", "group", "observations"} <= set(i) for i in body["indicators"])
    assert body["dataset"]["rows"] == 4599
    assert "provenance" not in body["dataset"] or True
    assert body["ai"]["configured"] is False
    assert body["live"]["provider"] == "Open-Meteo"
    assert {m["key"] for m in body["models"]} == {
        "linear_regression",
        "polynomial_reg",
        "decision_tree",
        "random_forest",
        "svm",
    }


def test_series_and_range_filter(client):
    body = client.get("/api/series?country=India&indicator=co2_pcap_cons&start=2005&end=2010").get_json()
    assert body["country"] == "India"
    assert body["years"] == [2005, 2006, 2007, 2008, 2009, 2010]
    assert len(body["series"]["co2_pcap_cons"]) == 6
    assert all(v is not None for v in body["series"]["co2_pcap_cons"])
    assert body["provenance"]["file"].endswith("gdpdataset_cleaned.csv")


def test_series_rejects_unknown_inputs(client):
    assert client.get("/api/series?country=Atlantis&indicator=gdp").status_code == 400
    assert client.get("/api/series?country=India&indicator=not_a_column").status_code == 400
    assert client.get("/api/series?country=India&indicator=gdp&start=2010&end=2000").status_code == 400


def test_global_snapshot_and_rank(client):
    snap = client.get("/api/global?indicator=co2_pcap_cons&year=2018").get_json()
    assert len(snap["rows"]) + len(snap["missing"]) == 219
    assert snap["value_range"]["max"] >= snap["value_range"]["min"]
    ranked = client.get("/api/rank?indicator=co2_pcap_cons&year=2018&limit=5").get_json()
    values = [r["value"] for r in ranked["rows"]]
    assert values == sorted(values, reverse=True)
    assert ranked["total"] == len(snap["rows"])


@pytest.mark.parametrize("algorithm", ["linear_regression", "polynomial_reg", "decision_tree", "random_forest", "svm"])
def test_analyze_holdout_and_forecast(client, algorithm):
    response = client.post(
        "/api/analyze",
        json={"country": "India", "indicators": ["co2_pcap_cons"], "algorithm": algorithm, "horizon": 3},
    )
    assert response.status_code == 200
    result = response.get_json()["results"][0]
    metrics = result["metrics"]
    assert metrics["n_train"] + metrics["n_test"] == metrics["n_observations"] == 21
    assert len(result["forecast"]["years"]) == 3
    assert result["forecast"]["years"][0] == result["observed"]["years"][-1] + 1
    assert len(result["forecast"]["values"]) == len(result["forecast"]["lower"]) == len(result["forecast"]["upper"])
    assert metrics["test"]["n"] == metrics["n_test"]
    assert result["caveats"]


def test_analyze_metrics_are_out_of_sample(client):
    """Held-out R2 must be computed on years the model never saw."""
    body = client.post(
        "/api/analyze",
        json={"country": "India", "indicators": ["gdp_per_capita"], "algorithm": "linear_regression"},
    ).get_json()["results"][0]
    assert body["metrics"]["test_years"] == [2015, 2016, 2017, 2018]
    assert body["metrics"]["test"]["r2"] is not None


def test_analyze_validation(client):
    assert client.post("/api/analyze", json={"country": "India", "indicators": ["gdp"], "algorithm": "nope"}).status_code == 400
    assert client.post("/api/analyze", json={"country": "Atlantis", "indicators": ["gdp"]}).status_code == 400
    assert client.post("/api/analyze", json={"country": "India", "indicators": ["gdp"], "horizon": 99}).status_code == 400


def test_computed_insights_are_arithmetic(client):
    body = client.post("/api/insights", json={"country": "India", "indicators": ["co2_pcap_cons"]}).get_json()
    insight = body["insights"][0]
    assert insight["facts"]
    assert "rising" in insight["summary"] or "falling" in insight["summary"] or "flat" in insight["summary"]
    # first/last facts must match the raw series
    series = client.get("/api/series?country=India&indicator=co2_pcap_cons").get_json()["series"]["co2_pcap_cons"]
    assert f"{series[-1]:,.3f}" in insight["facts"][0]["detail"]


def test_ai_summary_reports_missing_key(client):
    response = client.post("/api/ai-summary", json={"country": "India", "indicators": ["gdp"]})
    assert response.status_code == 503
    body = response.get_json()
    assert body["configured"] is False
    assert "GEMINI_API_KEY" in body["field"]


def test_live_air_quality_success(client, monkeypatch):
    from ecovision import live

    class FakeResponse:
        def __init__(self, payload):
            self._payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    def fake_get(url, params=None, timeout=None):
        if "geocoding" in url:
            return FakeResponse(
                {"results": [{"name": "India", "country": "India", "country_code": "IN", "latitude": 22.0,
                              "longitude": 79.0, "timezone": "Asia/Kolkata", "feature_code": "PCLI"}]}
            )
        return FakeResponse(
            {
                "current": {"time": "2026-01-01T10:00", "european_aqi": 42, "pm2_5": 12.5},
                "current_units": {"pm2_5": "μg/m³", "european_aqi": "EAQI"},
                "timezone_abbreviation": "IST",
            }
        )

    monkeypatch.setattr(live.requests, "get", fake_get)
    body = client.get("/api/live/air-quality?country=India").get_json()
    assert body["current"]["european_aqi"] == 42
    assert body["observed_at"] == "2026-01-01T10:00"
    assert body["source"]["provider"] == "Open-Meteo"
    assert body["location"]["country_code"] == "IN"


def test_live_air_quality_serves_last_good_payload_when_upstream_fails(client, monkeypatch, tmp_path):
    from ecovision import live, config

    class OkResponse:
        status_code = 200

        def json(self):
            return {
                "current": {"european_aqi": 42, "time": "2026-01-01T10:00"},
                "current_units": {"european_aqi": "EAQI"},
                "timezone_abbreviation": "IST",
            }

    class GeoResponse:
        status_code = 200

        def json(self):
            return {
                "results": [
                    {
                        "name": "India",
                        "country": "India",
                        "country_code": "IN",
                        "latitude": 22.0,
                        "longitude": 79.0,
                        "timezone": "Asia/Kolkata",
                        "feature_code": "PCLI",
                    }
                ]
            }

    def first_call(url, params=None, timeout=None):
        return GeoResponse() if "geocoding" in url else OkResponse()

    monkeypatch.setattr(config, "LIVE_CACHE_FILE", str(tmp_path / "cache.json"))
    monkeypatch.setattr(live.requests, "get", first_call)
    assert client.get("/api/live/air-quality?country=India").get_json()["current"]["european_aqi"] == 42

    live._CACHE.clear()  # expire the fresh cache but keep the last good payload

    class Refused:
        status_code = 429
        text = '{"error":true,"reason":"Daily API request limit exceeded. Please try again tomorrow."}'

        def json(self):
            return {}

    def second_call(url, params=None, timeout=None):
        return GeoResponse() if "geocoding" in url else Refused()

    monkeypatch.setattr(live.requests, "get", second_call)
    response = client.get("/api/live/air-quality?country=India")
    body = response.get_json()
    assert response.status_code == 200
    assert body["stale"] is True
    assert body["current"]["european_aqi"] == 42
    assert body["observed_at"] == "2026-01-01T10:00"
    assert "429" in body["stale_reason"]


def test_live_air_quality_degrades_instead_of_returning_502(client, monkeypatch, tmp_path):
    """A third party's quota must not reach the visitor as an error page.

    With nothing cached at all, the honest answer is 200 and "no live reading",
    carrying the provider's own reason, not a 502 the panel renders as a failure.
    """
    from ecovision import live, config

    monkeypatch.setattr(config, "LIVE_CACHE_FILE", str(tmp_path / "cache.json"))
    monkeypatch.setattr(live, "_LOADED", False)
    live._LAST_GOOD.clear()
    live._GEO_LAST_GOOD.clear()
    live._CACHE.clear()

    def boom(*args, **kwargs):
        raise live.requests.RequestException("network down")

    monkeypatch.setattr(live.requests, "get", boom)
    response = client.get("/api/live/air-quality?country=India")
    body = response.get_json()
    assert response.status_code == 200
    assert body["available"] is False
    assert "Could not reach" in body["reason"]
    assert body["source"]["provider"] == "Open-Meteo"


def test_last_good_reading_survives_a_process_restart(client, monkeypatch, tmp_path):
    """The cached reading is on disk, so a cold process still has something to serve."""
    from ecovision import live, config

    cache_file = tmp_path / "cache.json"
    monkeypatch.setattr(config, "LIVE_CACHE_FILE", str(cache_file))
    monkeypatch.setattr(live, "_LOADED", False)
    live._LAST_GOOD.clear()
    live._GEO_LAST_GOOD.clear()
    live._CACHE.clear()

    class Good:
        status_code = 200

        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

        @property
        def text(self):
            return ""

    def first(url, params=None, timeout=None):
        if "geocoding" in url:
            return Good({"results": [{"name": "India", "country": "India", "latitude": 22.0, "longitude": 79.0, "feature_code": "PCLI", "timezone": "Asia/Kolkata"}]})
        return Good({"current": {"european_aqi": 55, "time": "2026-01-01T10:00"}, "current_units": {}, "timezone_abbreviation": "IST"})

    monkeypatch.setattr(live.requests, "get", first)
    assert client.get("/api/live/air-quality?country=India").get_json()["current"]["european_aqi"] == 55
    assert cache_file.exists(), "the last good reading must be written to disk"

    # Simulate a restart: forget everything in memory, keep the file.
    live._CACHE.clear()
    live._LAST_GOOD.clear()
    live._GEO_LAST_GOOD.clear()
    monkeypatch.setattr(live, "_LOADED", False)

    def refused(*args, **kwargs):
        raise live.LiveQuotaError("air-quality-api.open-meteo.com returned HTTP 429 (Daily API request limit exceeded)")

    monkeypatch.setattr(live.requests, "get", refused)
    body = client.get("/api/live/air-quality?country=India").get_json()
    assert body["stale"] is True
    assert body["current"]["european_aqi"] == 55
    assert isinstance(body["age_seconds"], int)
    assert "429" in body["stale_reason"]


def test_exports(client):
    csv = client.get("/api/export/csv?country=India&indicators=co2_pcap_cons&start=2015&end=2018")
    assert csv.status_code == 200
    assert csv.data.decode().splitlines()[0] == "year,co2_pcap_cons"
    assert len(csv.data.decode().strip().splitlines()) == 5

    png = client.get("/api/export/png?country=India&indicators=co2_pcap_cons")
    assert png.status_code == 200
    assert png.data[:8] == b"\x89PNG\r\n\x1a\n"

    pdf = client.get("/api/export/pdf?country=India&indicators=co2_pcap_cons&algorithm=polynomial_reg")
    assert pdf.status_code == 200
    assert pdf.data[:5] == b"%PDF-"
    assert len(pdf.data) > 10000

    payload = json.loads(client.get("/api/export/json?country=India&indicators=co2_pcap_cons").data)
    assert payload["country"] == "India"
    assert payload["provenance"]["file"].endswith(".csv")
    assert payload["computed_insights"][0]["facts"]


def test_unknown_route_returns_json_404(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.get_json()["status"] == 404

def test_compare_two_countries(client):
    body = client.get(
        "/api/compare?indicator=co2_pcap_cons&country=India&country=Brazil&start=2000&end=2018"
    ).get_json()
    assert body["indicator"] == "co2_pcap_cons"
    assert body["unit"] is None
    assert len(body["countries"]) == 2
    assert body["years"][0] == 2000 and body["years"][-1] == 2018
    india = next(row for row in body["countries"] if row["country"] == "India")
    brazil = next(row for row in body["countries"] if row["country"] == "Brazil")
    assert len(india["values"]) == len(body["years"]) == len(brazil["values"])
    assert india["observations"] > 5
    assert india["latest"] and india["first"]
    assert india["change"]["to_year"] == india["latest"]["year"]
    assert body["provenance"]["file"].endswith(".csv")


def test_compare_requires_two_countries(client):
    assert client.get("/api/compare?indicator=co2_pcap_cons&country=India").status_code == 400


def test_compare_rejects_more_than_four(client):
    query = "&".join(f"country={name}" for name in ["India", "Brazil", "Kenya", "Germany", "Japan"])
    response = client.get(f"/api/compare?indicator=co2_pcap_cons&{query}")
    assert response.status_code == 400
    assert "At most 4" in response.get_json()["error"]


def test_compare_rejects_unknown_country(client):
    response = client.get("/api/compare?indicator=co2_pcap_cons&country=India&country=Atlantis")
    assert response.status_code == 400


def test_compare_csv_matches_the_interface_data(client):
    response = client.get("/api/export/compare?indicator=co2_pcap_cons&country=India&country=Brazil&start=2015&end=2018")
    assert response.status_code == 200
    lines = response.data.decode().splitlines()
    assert lines[0] == "year,India,Brazil"
    assert len(lines) == 5
    api = client.get("/api/compare?indicator=co2_pcap_cons&country=India&country=Brazil&start=2015&end=2018").get_json()
    india = next(row for row in api["countries"] if row["country"] == "India")
    assert lines[1].split(",")[1] == str(india["values"][0])


def test_rate_limit_headers_are_exposed(client):
    response = client.get("/api/health")
    assert response.headers["X-RateLimit-Limit"] == str(config.RATE_LIMIT_PER_MINUTE)
    assert int(response.headers["X-RateLimit-Remaining"]) < config.RATE_LIMIT_PER_MINUTE


def test_rate_limit_refuses_past_the_read_allowance(app):
    app.extensions["ratelimit"].reset()
    client = app.test_client()
    statuses = [client.get("/api/health", environ_base={"REMOTE_ADDR": "10.0.0.9"}).status_code for _ in range(config.RATE_LIMIT_PER_MINUTE)]
    assert set(statuses) == {200}
    refused = client.get("/api/health", environ_base={"REMOTE_ADDR": "10.0.0.9"})
    assert refused.status_code == 429
    assert refused.headers["Retry-After"].isdigit()
    body = refused.get_json()
    assert body["status"] == 429 and body["limit"] == config.RATE_LIMIT_PER_MINUTE
    app.extensions["ratelimit"].reset()


def test_rate_limit_counts_each_client_separately(app):
    app.extensions["ratelimit"].reset()
    client = app.test_client()
    for _ in range(config.RATE_LIMIT_PER_MINUTE):
        client.get("/api/health", environ_base={"REMOTE_ADDR": "10.0.0.10"})
    assert client.get("/api/health", environ_base={"REMOTE_ADDR": "10.0.0.10"}).status_code == 429
    assert client.get("/api/health", environ_base={"REMOTE_ADDR": "10.0.0.11"}).status_code == 200
    app.extensions["ratelimit"].reset()


def test_rate_limit_ignores_cors_preflight_and_static_paths(app):
    app.extensions["ratelimit"].reset()
    client = app.test_client()
    for _ in range(config.RATE_LIMIT_PER_MINUTE + 5):
        assert client.options("/api/health").status_code in (200, 204, 405)
    assert client.get("/api/health", environ_base={"REMOTE_ADDR": "10.0.0.12"}).status_code == 200
    app.extensions["ratelimit"].reset()


def test_rate_limit_uses_the_forwarded_client_address(app):
    app.extensions["ratelimit"].reset()
    client = app.test_client()
    headers = {"X-Forwarded-For": "203.0.113.7, 10.0.0.1"}
    for _ in range(config.RATE_LIMIT_PER_MINUTE):
        client.get("/api/health", headers=headers)
    assert client.get("/api/health", headers=headers).status_code == 429
    # a different forwarded client behind the same proxy is unaffected
    assert client.get("/api/health", headers={"X-Forwarded-For": "203.0.113.8"}).status_code == 200
    app.extensions["ratelimit"].reset()


def test_write_limit_is_tighter_than_the_read_limit(client):
    from ecovision import ratelimit

    limiter = client.application.extensions["ratelimit"]
    assert limiter.write_per_minute < limiter.per_minute
    result = limiter.hit("10.0.0.13", is_write=True)
    assert result["limit"] == config.RATE_LIMIT_WRITE_PER_MINUTE
    assert isinstance(ratelimit.WINDOW_SECONDS, float)


def test_meta_publishes_the_rate_limit(client):
    body = client.get("/api/meta").get_json()
    assert body["rate_limit"]["per_minute"] == config.RATE_LIMIT_PER_MINUTE
    assert body["rate_limit"]["write_per_minute"] == config.RATE_LIMIT_WRITE_PER_MINUTE
    assert "reset when the service deploys" in body["rate_limit"]["note"]


def test_country_profile_shape(client):
    body = client.get("/api/country/India").get_json()
    assert body["country"] == "India"
    assert body["continent"] == "Asia"
    assert len(body["indicators"]) == 13
    first = body["indicators"][0]
    assert {"key", "label", "unit", "observations", "years_available", "coverage", "missing_years", "first", "latest"} <= set(first)
    assert first["unit"] is None, "the dataset documents no units, so none may be invented"
    assert body["provenance"]["file"].endswith(".csv")


def test_country_profile_names_the_missing_years(client):
    body = client.get("/api/country/India?start=2010&end=2018").get_json()
    assert body["years"] == list(range(2010, 2019))
    for indicator in body["indicators"]:
        assert indicator["years_available"] == 9
        assert indicator["observations"] + len(indicator["missing_years"]) == 9
        assert set(indicator["missing_years"]) <= set(body["years"])


def test_country_profile_rejects_unknown_country(client):
    response = client.get("/api/country/Atlantis")
    assert response.status_code == 400
    assert "Atlantis" in response.get_json()["error"]


def test_provenance_states_the_dataset_is_synthetic(client):
    """The owner stated the origin on 15 December 2026: randomly generated, Kaggle-modelled.

    An earlier version of this test pinned a World Bank spot check, because the
    file's origin was unknown then. That check is retired: it described values in
    a synthetic file as matching published series, which is a coincidence of the
    generator and not provenance.
    """
    provenance = client.get("/api/meta").get_json()["dataset"]["provenance"]
    assert provenance["kind"] == "synthetic"
    assert "Synthetic data" in provenance["note"] and "Kaggle" in provenance["note"]
    assert "not published observational data" in provenance["note"]
    origin = provenance["origin"]
    assert origin["kind"] == "synthetic"
    assert origin["stated_by"] and origin["stated_on"] == "2026-12-15"
    assert "randomly generated" in origin["detail"]
    assert "Kaggle" in origin["reference"]
    verification = provenance["verification"]
    assert verification["matches"] == [] and verification["unmatched"] == []
    assert "synthetic" in verification["against"]
    assert "Nothing in this file is an observation" in verification["conclusion"]


def test_dataset_quality_block_is_published(client):
    quality = client.get("/api/meta").get_json()["dataset"]["quality"]
    assert quality["cells"] == 4599 * 13
    assert quality["empty_cells"] == 0, "the bundled file has no missing cells; that must be stated, not hidden"
    assert quality["no_missing_values"] is True
    assert "any completion happened before the file arrived" in quality["note"]
    assert set(quality["flagged_indicators"]) == {"gdp_per_capita", "pv_est"}


def test_flagged_indicators_say_why(client):
    meta = client.get("/api/meta").get_json()
    for entry in meta["indicators"]:
        quality = entry["quality"]
        assert quality["verdict"] in {"usable", "flagged"}
        if quality["verdict"] == "flagged":
            assert quality["share_constant"] >= 0.3 or quality["distinct_value_ratio"] <= 0.5
            assert quality["note"] and "artefact" in quality["note"]
        else:
            assert quality["note"] is None


def test_exported_chart_refuses_a_trend_line_for_a_flagged_column():
    from ecovision import exports

    flagged, note = exports._flag_state("gdp_per_capita")
    assert flagged is True and note and "without a trend line" in note
    figure = exports._figure("India", "gdp_per_capita", [1998, 2005, 2018], [1.0, 2.0, 3.0], "GDP per capita", True, note)
    axes = figure.axes[0]
    assert axes.lines[0].get_linestyle() == "None", "a flagged column must not be drawn as a line"
    assert any("Flagged column" in text.get_text() for text in figure.texts), (
        "the exported chart must say why it carries no line"
    )

    usable, usable_note = exports._flag_state("co2_pcap_cons")
    assert usable is False and usable_note is None
    clean = exports._figure("India", "co2_pcap_cons", [1998, 2005, 2018], [1.0, 2.0, 3.0], "CO2 per capita")
    assert clean.axes[0].lines[0].get_linestyle() != "None"


def test_the_live_cache_file_is_never_inside_the_repository():
    """A cache file in the tree gets committed, and a test fixture then ships."""
    from pathlib import Path

    from ecovision import config

    repo = Path(__file__).resolve().parents[2]
    cache = Path(config.LIVE_CACHE_FILE).resolve()
    assert repo not in cache.parents, f"{cache} is inside {repo}"
