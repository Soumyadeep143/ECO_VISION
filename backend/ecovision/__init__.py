"""EcoVision backend application factory."""
from __future__ import annotations

import logging
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

from . import config

log = logging.getLogger("ecovision")


def create_app() -> Flask:
    from .api import bp as api_bp
    from .data import get_dataset
    from .live import LiveDataError
    from .models import ModelError

    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 1_000_000
    app.json.sort_keys = False

    app.register_blueprint(api_bp)

    # Hosts probe a fixed path, and Render probes /health by default. The API
    # blueprint lives under /api, so without this alias a healthy service answers
    # 404 to its own health check and stays out of rotation while every screen
    # says it deployed. The alias answers exactly what /api/health answers.
    @app.get("/health")
    def _health_alias():
        from .api import health as api_health

        return api_health()

    from .ratelimit import install as install_ratelimit

    install_ratelimit(app)
    _register_frontend(app)

    dataset = get_dataset()
    log.info("dataset loaded: %s rows, %s countries, %s-%s", len(dataset.frame), len(dataset.countries), dataset.years[0], dataset.years[-1])
    for warning in dataset.warnings:
        log.warning("dataset: %s", warning)

    @app.errorhandler(ValueError)
    def _value_error(exc: ValueError):
        return jsonify({"error": str(exc), "status": 400}), 400

    @app.errorhandler(ModelError)
    def _model_error(exc: ModelError):
        return jsonify({"error": str(exc), "status": 400}), 400

    @app.errorhandler(LiveDataError)
    def _live_error(exc: LiveDataError):
        return jsonify({"error": str(exc), "status": 502, "live": True}), 502

    @app.errorhandler(404)
    def _not_found(_exc):
        return jsonify({"error": "Not found", "status": 404}), 404

    @app.errorhandler(405)
    def _not_allowed(_exc):
        return jsonify({"error": "Method not allowed", "status": 405}), 405

    @app.errorhandler(500)
    def _server_error(_exc):
        return jsonify({"error": "Internal server error", "status": 500}), 500

    @app.after_request
    def _headers(response):
        # CORS for /api/*. Hand-rolled rather than delegated so the behaviour is
        # the same locally, in tests and behind Render's proxy.
        if request.path.startswith("/api/"):
            origin = request.headers.get("Origin")
            allowed = config.allowed_origins()
            if origin and ("*" in allowed or origin.rstrip("/") in allowed):
                response.headers["Access-Control-Allow-Origin"] = "*" if "*" in allowed else origin
                response.headers["Vary"] = "Origin"
                response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
                response.headers["Access-Control-Allow-Headers"] = "Content-Type"
                response.headers["Access-Control-Max-Age"] = "86400"
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    return app


def _register_frontend(app: Flask) -> None:
    """Serve a locally built frontend when one exists (single-command local runs).

    In production the frontend is deployed separately and this stays dormant.
    """
    dist = Path(config.REPO_DIR) / "frontend" / "dist"
    if not dist.is_dir():
        return

    @app.get("/")
    def index():  # pragma: no cover - depends on a local build
        return send_from_directory(dist, "index.html")

    @app.get("/<path:path>")
    def frontend_asset(path: str):  # pragma: no cover
        if path.startswith("api/"):
            # Never let the SPA fallback swallow an unknown API path.
            return jsonify({"error": "Not found", "status": 404}), 404
        candidate = dist / path
        if candidate.is_file():
            return send_from_directory(dist, path)
        return send_from_directory(dist, "index.html")
