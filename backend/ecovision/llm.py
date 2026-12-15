"""A small provider router for the AI narrative.

Two providers are supported, in this order: Gemini (Google AI Studio) and Groq
(OpenAI-compatible chat completions). The order is fixed here because it is the
product decision; which one answers is not fixed, because it depends on what is
configured and on what is answering right now.

Rules this module keeps:

* Only configured providers are tried. With neither key set the caller gets
  ``AllProvidersFailed`` with an empty attempt list, and the route turns that
  into its existing 503 "not configured" answer.
* A failure that belongs to the provider (auth, quota, 429, 5xx, timeout,
  connection error) moves to the next configured provider and is recorded.
* A failure that belongs to us (a malformed request, 400/404/422) stops the
  chain. Retrying the same bad request elsewhere would hide our bug behind a
  second provider's error message.
* A provider that just failed is marked unhealthy for ``COOLDOWN_SECONDS``, so
  the next request goes straight to the provider that works instead of waiting
  on a dead one. The cooldown, not the process lifetime: a quota window resets.
* If every provider fails, the caller raises, so the route can fail visibly with
  the provider errors attached. Nothing here returns a canned or degraded text.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from typing import Any

import requests

from . import config

GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions"
COOLDOWN_SECONDS = 120


class RequestFault(RuntimeError):
    """The request we sent was wrong. Another provider would reject it too."""


class AllProvidersFailed(RuntimeError):
    """Every configured provider failed. The route reports these errors verbatim."""

    def __init__(self, attempts: list[dict[str, Any]]) -> None:
        self.attempts = attempts
        detail = "; ".join(f"{a['provider']}: {a['error']}" for a in attempts) or "no provider configured"
        super().__init__(detail)


@dataclass
class Provider:
    name: str
    model: str
    key: str
    healthy_until: float = 0.0
    last_error: str | None = None
    calls: int = 0
    failures: int = 0
    extra: dict[str, Any] = field(default_factory=dict)

    def healthy(self, now: float | None = None) -> bool:
        return (now or time.time()) >= self.healthy_until


_LOCK = threading.Lock()
_STATE: dict[str, dict[str, Any]] = {}


def _state(name: str) -> dict[str, Any]:
    with _LOCK:
        return _STATE.setdefault(name, {"healthy_until": 0.0, "last_error": None, "calls": 0, "failures": 0})


def configured_providers() -> list[Provider]:
    """Every provider this deployment has a key for, in product order."""
    providers: list[Provider] = []
    if config.GEMINI_API_KEY:
        providers.append(Provider("gemini", config.GEMINI_MODEL, config.GEMINI_API_KEY))
    if config.GROQ_API_KEY:
        providers.append(Provider("groq", config.GROQ_MODEL, config.GROQ_API_KEY))
    now = time.time()
    for provider in providers:
        state = _state(provider.name)
        provider.healthy_until = float(state["healthy_until"])
        provider.last_error = state["last_error"]
        provider.calls = int(state["calls"])
        provider.failures = int(state["failures"])
        provider.extra["healthy"] = provider.healthy(now)
    return providers


def _mark(name: str, error: str | None, healthy: bool) -> None:
    state = _state(name)
    with _LOCK:
        state["calls"] = int(state["calls"]) + 1
        if healthy:
            state["healthy_until"] = 0.0
            state["last_error"] = None
        else:
            state["failures"] = int(state["failures"]) + 1
            state["last_error"] = error
            state["healthy_until"] = time.time() + COOLDOWN_SECONDS


def _post(provider: Provider, prompt: str, timeout: float) -> str:
    if provider.name == "gemini":
        url = GEMINI_ENDPOINT.format(model=provider.model)
        response = requests.post(
            url,
            params={"key": provider.key},
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 800},
            },
            timeout=timeout,
        )
        _raise_for_status(response, provider)
        try:
            data = response.json()
        except ValueError as exc:
            raise _provider_fault(provider, "returned a response that was not JSON") from exc
        candidates = data.get("candidates") or []
        parts = (candidates[0].get("content", {}).get("parts") if candidates else None) or []
        text = "".join(part.get("text", "") for part in parts).strip()
        if not text:
            raise _provider_fault(provider, "returned no text")
        return text

    base = (config.GROQ_BASE_URL or "https://api.groq.com/openai/v1").rstrip("/")
    response = requests.post(
        f"{base}/chat/completions",
        headers={"Authorization": f"Bearer {provider.key}"},
        json={
            "model": provider.model,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.2,
            "max_tokens": 800,
        },
        timeout=timeout,
    )
    _raise_for_status(response, provider)
    try:
        data = response.json()
    except ValueError as exc:
        raise _provider_fault(provider, "returned a response that was not JSON") from exc
    choices = data.get("choices") or []
    text = ((choices[0].get("message") or {}).get("content") or "").strip() if choices else ""
    if not text:
        raise _provider_fault(provider, "returned no text")
    return text


def _raise_for_status(response: requests.Response, provider: Provider) -> None:
    if response.status_code < 400:
        return
    body = (response.text or "")[:200].replace("\n", " ")
    message = f"HTTP {response.status_code}"
    if body:
        message += f" ({body})"
    # 401/403/429 and 5xx are the provider's problem; any other 4xx is ours.
    if response.status_code in (401, 403, 429) or response.status_code >= 500:
        raise _provider_fault(provider, message)
    raise RequestFault(f"{provider.name}: {message}")


def _provider_fault(provider: Provider, message: str) -> RuntimeError:
    return _ProviderFault(f"{provider.name} {message}")


class _ProviderFault(RuntimeError):
    """A failure the provider owns: try the next one."""


def complete(prompt: str, timeout: float | None = None) -> dict[str, Any]:
    """Ask each configured provider in order until one answers.

    Returns ``{"text", "provider", "model", "attempts"}``. Raises
    ``AllProvidersFailed`` when every configured provider failed, or
    ``RequestFault`` when the request itself was wrong.
    """
    timeout = timeout or config.AI_TIMEOUT_SECONDS
    providers = configured_providers()
    attempts: list[dict[str, Any]] = []
    if not providers:
        raise AllProvidersFailed(attempts)

    # Healthy providers first, configured order kept inside each group.
    now = time.time()
    ordered = [p for p in providers if p.healthy(now)] + [p for p in providers if not p.healthy(now)]

    for provider in ordered:
        try:
            text = _post(provider, prompt, timeout)
        except RequestFault:
            _mark(provider.name, "request rejected as malformed", healthy=False)
            raise
        except _ProviderFault as exc:
            _mark(provider.name, str(exc), healthy=False)
            attempts.append({"provider": provider.name, "model": provider.model, "error": str(exc)})
            continue
        except requests.RequestException as exc:
            message = f"{exc.__class__.__name__}: {exc}"
            _mark(provider.name, message, healthy=False)
            attempts.append({"provider": provider.name, "model": provider.model, "error": message})
            continue
        _mark(provider.name, None, healthy=True)
        attempts.append({"provider": provider.name, "model": provider.model, "error": None})
        return {"text": text, "provider": provider.name, "model": provider.model, "attempts": attempts}

    raise AllProvidersFailed(attempts)


def health() -> dict[str, Any]:
    """What the UI needs to say who would answer, and who actually did."""
    providers = configured_providers()
    now = time.time()
    chain = [
        {
            "provider": p.name,
            "model": p.model,
            "healthy": p.healthy(now),
            "last_error": p.last_error,
            "calls": p.calls,
            "failures": p.failures,
        }
        for p in providers
    ]
    active = next((c for c in chain if c["healthy"]), None)
    return {
        "configured": bool(providers),
        "provider": active["provider"] if active else None,
        "model": active["model"] if active else None,
        "chain": chain,
        "note": None
        if providers
        else "No GEMINI_API_KEY or GROQ_API_KEY is set on this deployment, so AI-written narrative is unavailable. Computed insights still work.",
    }
