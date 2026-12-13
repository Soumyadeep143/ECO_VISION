"""In-process rate limiting for the public API.

The counters live in this process. That makes the limit real for one instance
and approximate the moment the service runs on more than one: each instance
keeps its own counts, and a deploy resets them. It is stated here, in the
roadmap and in the API docs rather than presented as a shared quota.
"""
from __future__ import annotations

import threading
import time
from typing import Callable

from flask import Flask, g, jsonify, request

from . import config

WINDOW_SECONDS = 60.0


class FixedWindowLimiter:
    """Counts requests per client per minute, separately for reads and writes."""

    def __init__(
        self,
        per_minute: int,
        write_per_minute: int,
        window: float = WINDOW_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.per_minute = per_minute
        self.write_per_minute = write_per_minute
        self.window = window
        self._clock = clock
        self._lock = threading.Lock()
        self._buckets: dict[tuple[str, bool], tuple[float, int]] = {}
        self._pruned_at = 0.0

    def limit_for(self, is_write: bool) -> int:
        return self.write_per_minute if is_write else self.per_minute

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()
            self._pruned_at = 0.0

    def _prune(self, now: float) -> None:
        if now - self._pruned_at < self.window:
            return
        self._pruned_at = now
        stale = [key for key, (start, _) in self._buckets.items() if now - start >= self.window]
        for key in stale:
            del self._buckets[key]

    def hit(self, key: str, is_write: bool) -> dict:
        limit = self.limit_for(is_write)
        if limit <= 0:
            return {"allowed": True, "limit": 0, "remaining": 0, "retry_after": 0}
        now = self._clock()
        bucket_key = (key, is_write)
        with self._lock:
            self._prune(now)
            start, count = self._buckets.get(bucket_key, (now, 0))
            if now - start >= self.window:
                start, count = now, 0
            count += 1
            self._buckets[bucket_key] = (start, count)
            retry_after = max(1, int(round(self.window - (now - start))))
        return {
            "allowed": count <= limit,
            "limit": limit,
            "remaining": max(0, limit - count),
            "retry_after": retry_after,
        }


def client_key() -> str:
    """The client's address, as seen through the proxy in front of the service."""
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    return request.remote_addr or "unknown"


def _headers(response, result: dict) -> None:
    if result["limit"]:
        response.headers["X-RateLimit-Limit"] = str(result["limit"])
        response.headers["X-RateLimit-Remaining"] = str(result["remaining"])
        response.headers["X-RateLimit-Window"] = "60"


def install(app: Flask) -> None:
    limiter = FixedWindowLimiter(config.RATE_LIMIT_PER_MINUTE, config.RATE_LIMIT_WRITE_PER_MINUTE)
    app.extensions["ratelimit"] = limiter

    @app.before_request
    def _enforce():
        if not request.path.startswith("/api/") or request.method == "OPTIONS":
            return None
        result = limiter.hit(client_key(), request.method in {"POST", "PUT", "PATCH", "DELETE"})
        g.rate_limit = result
        if result["allowed"]:
            return None
        response = jsonify(
            {
                "error": "Too many requests",
                "status": 429,
                "limit": result["limit"],
                "retry_after": result["retry_after"],
                "detail": "This API limits requests per client per minute. Wait retry_after seconds.",
            }
        )
        response.status_code = 429
        response.headers["Retry-After"] = str(result["retry_after"])
        _headers(response, result)
        return response

    @app.after_request
    def _expose_limit(response):
        result = g.get("rate_limit")
        if result:
            _headers(response, result)
        return response
