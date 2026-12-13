import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="session")
def app():
    from ecovision import create_app

    application = create_app()
    application.config.update(TESTING=True)
    return application


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture(autouse=True)
def _reset_ratelimit(app):
    app.extensions["ratelimit"].reset()
    yield


@pytest.fixture(autouse=True)
def _clear_live_cache():
    from ecovision import live

    live._CACHE.clear()
    live._LAST_GOOD.clear()
    yield
    live._CACHE.clear()
    live._LAST_GOOD.clear()
