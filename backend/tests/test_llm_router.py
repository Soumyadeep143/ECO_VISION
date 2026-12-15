"""The provider router: fallback, all-fail, and no fallthrough on our own bad request.

No network: ``requests.post`` is replaced by a fake that answers per provider, so
each test states exactly which provider fails and how.
"""
from __future__ import annotations

import pytest

from ecovision import config, llm


class FakeResponse:
    def __init__(self, status_code: int, payload: dict | None = None, text: str = "") -> None:
        self.status_code = status_code
        self._payload = payload or {}
        self.text = text or ""

    def json(self) -> dict:
        return self._payload


GEMINI_OK = {"candidates": [{"content": {"parts": [{"text": "gemini answer"}]}}]}
GROQ_OK = {"choices": [{"message": {"content": "groq answer"}}]}


@pytest.fixture(autouse=True)
def both_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "GEMINI_API_KEY", "gemini-test-key")
    monkeypatch.setattr(config, "GROQ_API_KEY", "groq-test-key")
    monkeypatch.setattr(config, "GEMINI_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setattr(config, "GROQ_MODEL", "openai/gpt-oss-120b")
    llm._STATE.clear()


def fake_post(responses: dict[str, FakeResponse], calls: list[str]):
    def _post(url, **kwargs):
        provider = "gemini" if "generativelanguage" in url else "groq"
        calls.append(provider)
        response = responses[provider]
        if isinstance(response, Exception):
            raise response
        return response
    return _post


def test_gemini_answers_first(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    monkeypatch.setattr(llm.requests, "post", fake_post({"gemini": FakeResponse(200, GEMINI_OK), "groq": FakeResponse(200, GROQ_OK)}, calls))
    result = llm.complete("prompt")
    assert result["provider"] == "gemini" and result["text"] == "gemini answer"
    assert calls == ["gemini"], "a healthy first provider must not call the second"
    assert llm.health()["provider"] == "gemini"


def test_quota_failure_falls_through_to_groq_and_is_recorded(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    responses = {
        "gemini": FakeResponse(429, text='{"error":"quota exceeded"}'),
        "groq": FakeResponse(200, GROQ_OK),
    }
    monkeypatch.setattr(llm.requests, "post", fake_post(responses, calls))
    result = llm.complete("prompt")
    assert result["provider"] == "groq" and result["text"] == "groq answer"
    assert calls == ["gemini", "groq"]
    assert [a["provider"] for a in result["attempts"]] == ["gemini", "groq"]
    assert "429" in (result["attempts"][0]["error"] or "")
    state = llm.health()
    assert state["provider"] == "groq", "health must name the provider that answered"
    chain = {entry["provider"]: entry for entry in state["chain"]}
    assert chain["gemini"]["healthy"] is False and "429" in (chain["gemini"]["last_error"] or "")
    assert chain["groq"]["healthy"] is True


def test_server_error_and_timeout_also_fall_through(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    for failure in (FakeResponse(503, text="upstream unavailable"), requests.Timeout("timed out")):
        llm._STATE.clear()
        calls: list[str] = []
        monkeypatch.setattr(llm.requests, "post", fake_post({"gemini": failure, "groq": FakeResponse(200, GROQ_OK)}, calls))
        result = llm.complete("prompt")
        assert result["provider"] == "groq"
        assert calls == ["gemini", "groq"]


def test_all_providers_failing_raises_with_every_error(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    responses = {"gemini": FakeResponse(500, text="boom"), "groq": FakeResponse(401, text="bad key")}
    monkeypatch.setattr(llm.requests, "post", fake_post(responses, calls))
    with pytest.raises(llm.AllProvidersFailed) as excinfo:
        llm.complete("prompt")
    attempts = excinfo.value.attempts
    assert [a["provider"] for a in attempts] == ["gemini", "groq"]
    assert all(a["error"] for a in attempts)
    state = llm.health()
    assert state["configured"] is True
    assert state["provider"] is None, "nothing is healthy, so no provider may be named as active"


def test_our_own_bad_request_does_not_fall_through(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    responses = {"gemini": FakeResponse(400, text="bad request"), "groq": FakeResponse(200, GROQ_OK)}
    monkeypatch.setattr(llm.requests, "post", fake_post(responses, calls))
    with pytest.raises(llm.RequestFault):
        llm.complete("prompt")
    assert calls == ["gemini"], "a malformed request must not be retried on the next provider"


def test_no_keys_means_not_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    monkeypatch.setattr(config, "GROQ_API_KEY", "")
    llm._STATE.clear()
    state = llm.health()
    assert state["configured"] is False and state["chain"] == []
    with pytest.raises(llm.AllProvidersFailed):
        llm.complete("prompt")


def test_ai_summary_reports_the_provider_that_answered(client, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    responses = {"gemini": FakeResponse(429, text="quota"), "groq": FakeResponse(200, GROQ_OK)}
    monkeypatch.setattr(llm.requests, "post", fake_post(responses, calls))
    body = client.post("/api/ai-summary", json={"country": "India", "indicators": ["co2_pcap_cons"]}).get_json()
    assert body["provider"] == "groq" and body["text"] == "groq answer"
    assert body["attempts"][0]["provider"] == "gemini" and body["attempts"][0]["error"]


def test_ai_summary_fails_visibly_when_every_provider_fails(client, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    responses = {"gemini": FakeResponse(500, text="boom"), "groq": FakeResponse(429, text="quota")}
    monkeypatch.setattr(llm.requests, "post", fake_post(responses, calls))
    response = client.post("/api/ai-summary", json={"country": "India", "indicators": ["co2_pcap_cons"]})
    assert response.status_code == 502
    body = response.get_json()
    assert "gemini" in body["error"] and "groq" in body["error"]
    assert {a["provider"] for a in body["attempts"]} == {"gemini", "groq"}


def test_meta_reports_the_chain(client) -> None:
    body = client.get("/api/meta").get_json()
    ai = body["ai"]
    assert ai["configured"] is True
    assert [entry["provider"] for entry in ai["chain"]] == ["gemini", "groq"]
    assert ai["provider"] == "gemini" and ai["model"] == "gemini-3.5-flash-lite"
