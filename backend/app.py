"""WSGI entry point.

Local:      python app.py
Production: gunicorn app:app --bind 0.0.0.0:$PORT
"""
from __future__ import annotations

import os

from ecovision import create_app

app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=os.getenv("FLASK_DEBUG") == "1")
