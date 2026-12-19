from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import config as app_config
from app.api.settings import router
from app.services.env_store import format_env_value, update_env_file


@pytest.fixture()
def env_file(tmp_path, monkeypatch):
    path = tmp_path / ".env"
    monkeypatch.setattr(app_config, "ENV_FILE", path)
    monkeypatch.setattr(app_config, "BASE_DIR", tmp_path)
    monkeypatch.setitem(app_config.Settings.model_config, "env_file", str(path))
    # Echte Umgebungsvariablen duerfen die Tests nicht beeinflussen
    for key in list(__import__("os").environ):
        if key.upper() in {f.upper() for f in app_config.Settings.model_fields}:
            monkeypatch.delenv(key, raising=False)
    app_config.get_settings.cache_clear()
    yield path
    app_config.get_settings.cache_clear()


@pytest.fixture()
def client(env_file):
    app = FastAPI()
    app.include_router(router)
    return TestClient(app, client=("127.0.0.1", 50000), base_url="http://127.0.0.1:8000")


def _field(data, key):
    for g in data["groups"]:
        for f in g["fields"]:
            if f["key"] == key:
                return f
    raise KeyError(key)


def test_fresh_install_requires_setup(client):
    data = client.get("/api/settings").json()
    assert data["setup_required"] is True
    assert data["env_file_exists"] is False


def test_secrets_are_never_returned(client):
    r = client.put("/api/settings", json={"values": {"STEAM_API_KEY": "ABCDEF1234567890SECRET"}})
    assert r.status_code == 200
    assert "ABCDEF1234567890SECRET" not in r.text
    f = _field(client.get("/api/settings").json(), "STEAM_API_KEY")
    assert f["value"] is None and f["has_value"] is True and f["masked"].endswith("CRET")


def test_empty_secret_keeps_value_and_clear_removes_it(client, env_file):
    client.put("/api/settings", json={"values": {"GEMINI_API_KEY": "key-one-12345"}})
    client.put("/api/settings", json={"values": {"GEMINI_API_KEY": ""}})
    assert "key-one-12345" in env_file.read_text(encoding="utf-8")
    client.put("/api/settings", json={"clear_keys": ["GEMINI_API_KEY"]})
    assert "GEMINI_API_KEY" not in env_file.read_text(encoding="utf-8")


def test_setup_complete_flag(client):
    client.put("/api/settings", json={"values": {}, "mark_setup_complete": True})
    assert client.get("/api/settings").json()["setup_required"] is False


def test_existing_config_counts_as_set_up(client, env_file):
    env_file.write_text("STEAM_API_KEY=abc123456789\n", encoding="utf-8")
    app_config.get_settings.cache_clear()
    assert client.get("/api/settings").json()["setup_required"] is False


def test_other_lines_and_comments_survive(client, env_file):
    env_file.write_text("# mein Kommentar\r\nCUSTOM_THING=1\r\nAPP_PORT=8000\r\n", encoding="utf-8")
    r = client.put("/api/settings", json={"values": {"APP_PORT": "8100"}})
    assert r.status_code == 200 and r.json()["restart_required"] is True
    text = env_file.read_bytes().decode("utf-8")
    assert "# mein Kommentar" in text and "CUSTOM_THING=1" in text and "APP_PORT=8100" in text
    assert "\r\n" in text  # Zeilenenden bleiben erhalten
    assert env_file.with_name(".env.bak").exists()


@pytest.mark.parametrize("key,value", [("APP_PORT", "99999"), ("APP_PORT", "abc"), ("STEAM_ID_64", "123"),
                                       ("SPOTIFY_REDIRECT_URI", "ftp://x"), ("VOD_MIN_PROGRESS_PERCENT", "150")])
def test_validation_rejects_bad_values(client, key, value):
    r = client.put("/api/settings", json={"values": {key: value}})
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)


def test_unknown_key_rejected(client):
    assert client.put("/api/settings", json={"values": {"PATH": "x"}}).status_code == 422


def test_non_local_access_is_refused(env_file):
    app = FastAPI()
    app.include_router(router)
    remote = TestClient(app, client=("192.168.1.20", 5000), base_url="http://127.0.0.1:8000")
    assert remote.get("/api/settings").status_code == 403
    local = TestClient(app, client=("127.0.0.1", 5000), base_url="http://127.0.0.1:8000")
    assert local.get("/api/settings", headers={"Origin": "https://evil.example"}).status_code == 403
    assert local.get("/api/settings", headers={"Host": "evil.example"}).status_code == 403


@pytest.mark.parametrize("value", [
    "plain", "with space", r"C:\Users\Max Muster\Downloads", r"%APPDATA%\com.ynotv.app\ynotv.db",
    "has#hash", "pa$$word", "it's", 'say "hi"', r"back\slash'quote", "AIzaSy-_abc123",
])
def test_env_values_roundtrip_through_pydantic_settings(tmp_path, value):
    path = tmp_path / ".env"
    update_env_file(path, {"GEMINI_API_KEY": value, "STEAM_ID_64": "76561198000000000"})
    s = app_config.Settings(_env_file=str(path))
    assert s.gemini_api_key == value
    assert s.steam_id_64 == "76561198000000000"
    assert format_env_value("") == ""
