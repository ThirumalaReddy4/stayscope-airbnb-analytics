import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

import database
from app import app as flask_app


@pytest.fixture(scope="session", autouse=True)
def _db():
    database.ensure_database()


@pytest.fixture()
def client():
    flask_app.config["TESTING"] = True
    return flask_app.test_client()
