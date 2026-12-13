"""Legacy entry point kept so existing commands keep working.

The application now lives in the `ecovision` package; this module only forwards
to it. Run `python app.py` (or gunicorn app:app) instead.
"""
from __future__ import annotations

import os

from app import app

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=os.getenv("FLASK_DEBUG") == "1")
