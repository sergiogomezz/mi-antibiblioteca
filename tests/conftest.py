import pytest

from antibiblioteca import app as module


@pytest.fixture(autouse=True)
def allow_test_host(monkeypatch):
    # Starlette's TestClient sends "Host: testserver".
    monkeypatch.setattr(module, "ALLOWED_HOSTS", {*module.ALLOWED_HOSTS, "testserver"})
