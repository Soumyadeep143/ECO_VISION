"""Runtime configuration, all overridable by environment variables."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

APP_VERSION = "2.2.0"

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent
DATASET_PATH = Path(os.getenv("DATASET_PATH") or (BACKEND_DIR / "datasets" / "gdpdataset_cleaned.csv"))

# Requests allowed per client per minute. 0 disables the limiter. The write
# limit is deliberately tighter: the model endpoints are the expensive ones.
RATE_LIMIT_PER_MINUTE = int(os.getenv("RATE_LIMIT_PER_MINUTE", "240"))
RATE_LIMIT_WRITE_PER_MINUTE = int(os.getenv("RATE_LIMIT_WRITE_PER_MINUTE", "30"))

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
# Gemini retires model strings, and a retired string keeps answering: the API
# silently routes it to a replacement, so the code would name one model and call
# another. `gemini-2.5-flash` is in that state (Google's model page routes it to
# `gemini-3.5-flash-lite`), so the default names the current model directly.
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
# Overridable so a proxy, a test, or a fault-injection run can point the Gemini
# path somewhere else without editing the module.
GEMINI_BASE_URL = os.getenv("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta").strip()

# The second provider in the router. Groq serves an OpenAI-compatible chat
# completions API, so the same code path covers any compatible endpoint when the
# base URL is overridden.
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
# The account's own model list is the reference: llama-3.3-70b-versatile is not
# served to this key, openai/gpt-oss-120b is. A wrong id here turns the fallback
# provider into a 404, so the summary fails at the second hop instead of the first.
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
GROQ_BASE_URL = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1").strip()
# One budget for one provider call. The router treats a timeout as the provider's
# fault and moves on, so a narrative request can take at most two of these.
AI_TIMEOUT_SECONDS = float(os.getenv("AI_TIMEOUT_SECONDS", "25"))

# The upstream air-quality model refreshes hourly, so caching for an hour costs
# nothing in accuracy and quarters the calls made against a free daily quota.
LIVE_CACHE_TTL_SECONDS = int(os.getenv("LIVE_CACHE_TTL_SECONDS", "3600"))
LIVE_HTTP_TIMEOUT = float(os.getenv("LIVE_HTTP_TIMEOUT", "8"))
# Overridable so a test, or an operator behind a proxy, can point the live path
# somewhere else without editing the module.
LIVE_GEOCODE_URL = os.getenv("LIVE_GEOCODE_URL", "https://geocoding-api.open-meteo.com/v1/search")
LIVE_AIR_QUALITY_URL = os.getenv("LIVE_AIR_QUALITY_URL", "https://air-quality-api.open-meteo.com/v1/air-quality")
# The last good upstream payload is written here so a process that has just
# started can still answer with the previous reading instead of an error. The
# host's disk is ephemeral, so this survives a restart but not a redeploy.
# Deliberately outside the repository: a cache file inside the tree gets
# committed by an unthinking `git add -A`, and a test fixture written there then
# ships to production as if it were a real reading.
LIVE_CACHE_FILE = os.getenv(
    "LIVE_CACHE_FILE",
    str(Path(tempfile.gettempdir()) / "ecovision-live-cache.json"),
)

def allowed_origins() -> list[str]:
    """Origins allowed to call /api/* from a browser.

    This API is public, read-only and credential-free (no cookies, no auth), so
    the default is any origin. An operator narrows it by setting
    ALLOWED_ORIGINS to a comma-separated list.
    """
    raw = os.getenv("ALLOWED_ORIGINS", "").strip()
    if not raw or raw == "*":
        return ["*"]
    origins = [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    return origins or ["*"]
