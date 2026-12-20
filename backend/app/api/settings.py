from __future__ import annotations

import ipaddress
import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app import config as app_config
from app.config import get_settings
from app.services.env_store import update_env_file

_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _require_local(request: Request) -> None:
    """Einstellungen nur vom eigenen Rechner aus: Client, Host-Header und Origin muessen lokal sein."""
    client_host = request.client.host if request.client else ""
    if client_host not in _LOCAL_HOSTS:
        raise HTTPException(status_code=403, detail="Einstellungen sind nur lokal erreichbar.")
    host = urlsplit("//" + (request.headers.get("host") or "")).hostname
    if host not in _LOCAL_HOSTS:
        raise HTTPException(status_code=403, detail="Ungültiger Host-Header.")
    origin = request.headers.get("origin") or request.headers.get("referer")
    if origin and urlsplit(origin).hostname not in _LOCAL_HOSTS:
        raise HTTPException(status_code=403, detail="Ungültige Origin.")


@dataclass(frozen=True)
class FieldDef:
    key: str
    label: str
    kind: str  # text | secret | path | number | url | token
    help: str = ""
    placeholder: str = ""
    restart: bool = False
    must_exist: bool = False  # Pfad muss vorhanden sein (sonst wird er automatisch angelegt)

    @property
    def attr(self) -> str:
        return self.key.lower()


@dataclass(frozen=True)
class GroupDef:
    id: str
    title: str
    description: str
    optional: bool
    fields: tuple[FieldDef, ...]


GROUPS: tuple[GroupDef, ...] = (
    GroupDef(
        "general", "Allgemein & Pfade",
        "Wo Media DNA Daten und Sicherungen ablegt. Die Vorgaben passen für die meisten Setups.",
        False,
        (
            FieldDef("DB_PATH", "Datenbank", "path", "Relative Pfade gelten ab dem Projektordner.", "data/media_dna.db", restart=True),
            FieldDef("BACKUP_DIR", "Backup-Ordner", "path", "Tägliche Sicherung der Datenbank. Kann auf einem anderen Laufwerk liegen.", "data/backups"),
            FieldDef("BACKUP_KEEP_COUNT", "Backups behalten", "number", "Anzahl der aufbewahrten Sicherungen.", "14"),
            FieldDef("APP_HOST", "Host", "text", "Nur ändern, wenn du weißt, was du tust. 127.0.0.1 = nur dieser Rechner.", "127.0.0.1", restart=True),
            FieldDef("APP_PORT", "Port", "number", "Die YouTube-Erweiterung ist auf Port 8000 eingestellt.", "8000", restart=True),
            FieldDef("LOCAL_INGEST_TOKEN", "Token für die YouTube-Erweiterung", "token", "Schützt die lokale Schnittstelle. Denselben Wert trägst du in den Optionen der Erweiterung ein."),
        ),
    ),
    GroupDef(
        "steam", "Steam", "Spielzeiten und Bibliothek.", True,
        (
            FieldDef("STEAM_API_KEY", "Steam Web API Key", "secret", "Erstellen unter steamcommunity.com/dev/apikey.", "32 Zeichen"),
            FieldDef("STEAM_ID_64", "SteamID64", "text", "17-stellige Zahl deines Profils.", "76561198000000000"),
            FieldDef("STEAM_IGNORED_APPIDS", "Ignorierte Steam App-IDs", "text", "Kommagetrennte App-IDs f?r Tools/Overlays (z. B. Crosshair X, Wallpaper Engine), die nicht gez?hlt werden sollen.", "1366800, 431960"),
        ),
    ),
    GroupDef(
        "regal", "Regal (Buecher, Hoerbuecher & Manga)", "Lokale Regal-Instanz fuer Hoerbuch-, E-Book- und Manga-Fortschritt (inkl. KOReader).", True,
        (
            FieldDef("REGAL_URL", "Regal Server-URL", "url", "Lokale Adresse deiner Regal-Instanz.", "http://127.0.0.1:8765"),
        ),
    ),
    GroupDef(
        "ynotv", "ynoTV & TMDB", "Live-TV, Filme und Serien aus ynoTV, angereichert über TMDB.", True,
        (
            FieldDef("YNOTV_DB_PATH", "ynoTV-Datenbank", "path", "Umgebungsvariablen wie %APPDATA% sind erlaubt.", "%APPDATA%\\com.ynotv.app\\ynotv.db", must_exist=True),
            FieldDef("YNOTV_PIPE_PREFIX", "mpv-Pipe-Prefix", "text", "Nur bei abweichender ynoTV-Konfiguration ändern.", "mpv-socket-", restart=True),
            FieldDef("TMDB_READ_ACCESS_TOKEN", "TMDB Read Access Token", "secret", "Zu finden in den TMDB-Kontoeinstellungen unter API.", "eyJ..."),
            FieldDef("VOD_MIN_PROGRESS_PERCENT", "Mindestfortschritt für Filme/Serien (%)", "number", "Ab diesem Fortschritt zählt eine Sitzung.", "25"),
        ),
    ),
    GroupDef(
        "spotify", "Spotify", "Live-Anzeige und automatisches Logging. Nach dem Speichern im Sync-Menü auf \"Verbinden\" klicken.", True,
        (
            FieldDef("SPOTIFY_CLIENT_ID", "Client ID", "text", "Aus der Spotify Developer Console.", "32 Zeichen"),
            FieldDef("SPOTIFY_CLIENT_SECRET", "Client Secret", "secret", "Aus derselben App.", "32 Zeichen"),
            FieldDef("SPOTIFY_REDIRECT_URI", "Redirect-URI", "url", "Muss exakt so in der Spotify-App eingetragen sein.", "http://127.0.0.1:8000/api/auth/spotify/callback"),
        ),
    ),
    GroupDef(
        "listenbrainz", "ListenBrainz", "Alternative zu Spotify. Pausiert automatisch, sobald Spotify verbunden ist.", True,
        (
            FieldDef("LISTENBRAINZ_USERNAME", "Benutzername", "text", "", "dein-name"),
            FieldDef("LISTENBRAINZ_TOKEN", "User Token", "secret", "Unter listenbrainz.org/settings.", "UUID"),
        ),
    ),
    GroupDef(
        "ai", "KI, Games & YouTube", "Fuer Geschmacksprofil, Empfehlungen, Game-Metadaten und YouTube-Details.", True,
        (
            FieldDef("GEMINI_API_KEY", "Gemini API Key", "secret", "Aus Google AI Studio.", "AIza..."),
            FieldDef("GEMINI_MODEL", "Gemini-Modell", "text", "", "gemini-3.5-flash-lite"),
            FieldDef("IGDB_CLIENT_ID", "IGDB Client ID", "text", "Twitch Developer Console.", ""),
            FieldDef("IGDB_CLIENT_SECRET", "IGDB Client Secret", "secret", "", ""),
            FieldDef("YOUTUBE_DATA_API_KEY", "YouTube Data API Key", "secret", "Google Cloud Console, YouTube Data API v3.", "AIza..."),
        ),
    ),
)

FIELDS: dict[str, FieldDef] = {f.key: f for g in GROUPS for f in g.fields}
_CONFIGURED_PROBES = (
    "steam_api_key", "spotify_client_id", "gemini_api_key", "listenbrainz_username",
    "youtube_data_api_key", "tmdb_read_access_token", "igdb_client_id",
)


# ─── Antwortmodelle ─────────────────────────────────────────────────────────

class FieldOut(BaseModel):
    key: str
    label: str
    kind: str
    help: str
    placeholder: str
    restart_required: bool
    value: str | None
    has_value: bool
    masked: str | None
    path_exists: bool | None
    path_must_exist: bool


class GroupOut(BaseModel):
    id: str
    title: str
    description: str
    optional: bool
    fields: list[FieldOut]


class SettingsResponse(BaseModel):
    setup_required: bool
    env_file_exists: bool
    groups: list[GroupOut]


class SettingsSaveRequest(BaseModel):
    values: dict[str, str] = Field(default_factory=dict)
    clear_keys: list[str] = Field(default_factory=list)
    mark_setup_complete: bool = False


class SettingsSaveResponse(BaseModel):
    saved_keys: list[str]
    restart_required: bool
    warnings: list[str]
    settings: SettingsResponse


# ─── Hilfsfunktionen ────────────────────────────────────────────────────────

def _mask(value: str) -> str:
    return "••••" + value[-4:] if len(value) > 8 else "••••"


def _current_value(field: FieldDef) -> str:
    raw = getattr(get_settings(), field.attr)
    return "" if raw is None else str(raw)


def _path_exists(raw: str) -> bool | None:
    if not raw.strip():
        return None
    p = Path(os.path.expandvars(raw))
    if not p.is_absolute():
        p = app_config.BASE_DIR / p
    return p.exists()


def _setup_required() -> bool:
    s = get_settings()
    if s.setup_completed:
        return False
    return not any(str(getattr(s, attr) or "").strip() for attr in _CONFIGURED_PROBES)


def build_settings_response() -> SettingsResponse:
    groups: list[GroupOut] = []
    for g in GROUPS:
        fields: list[FieldOut] = []
        for f in g.fields:
            current = _current_value(f)
            secret = f.kind == "secret"
            fields.append(
                FieldOut(
                    key=f.key, label=f.label, kind=f.kind, help=f.help, placeholder=f.placeholder,
                    restart_required=f.restart,
                    value=None if secret else current,
                    has_value=bool(current.strip()),
                    masked=_mask(current) if secret and current.strip() else None,
                    path_exists=_path_exists(current) if f.kind == "path" else None,
                    path_must_exist=f.must_exist,
                )
            )
        groups.append(GroupOut(id=g.id, title=g.title, description=g.description, optional=g.optional, fields=fields))
    return SettingsResponse(
        setup_required=_setup_required(),
        env_file_exists=app_config.ENV_FILE.exists(),
        groups=groups,
    )


def _clean_path(raw: str) -> str:
    v = raw.strip().strip('"').strip("'").strip()
    while len(v) > 3 and v[-1] in "\\/":
        v = v[:-1]
    return v


def _validate(field: FieldDef, raw: str) -> str:
    v = _clean_path(raw) if field.kind == "path" else raw.strip()
    if not v:
        return v
    try:
        if field.key in ("APP_PORT",):
            if not 1 <= int(v) <= 65535:
                raise ValueError
        elif field.key == "BACKUP_KEEP_COUNT":
            if int(v) < 1:
                raise ValueError
        elif field.key == "VOD_MIN_PROGRESS_PERCENT":
            if not 0 <= float(v) <= 100:
                raise ValueError
        elif field.key == "STEAM_ID_64":
            if not (v.isdigit() and len(v) == 17):
                raise ValueError
        elif field.key == "APP_HOST":
            if v not in _LOCAL_HOSTS:
                raise ValueError
        elif field.kind == "url":
            parts = urlsplit(v)
            if parts.scheme not in ("http", "https") or not parts.netloc:
                raise ValueError
            if field.key == "REGAL_URL":
                h = (parts.hostname or "").lower()
                if h not in _LOCAL_HOSTS:
                    ip = ipaddress.ip_address(h)
                    if not (ip.is_loopback or ip.is_private):
                        raise ValueError
    except ValueError:
        hints = {
            "APP_PORT": "Zahl zwischen 1 und 65535",
            "BACKUP_KEEP_COUNT": "ganze Zahl ab 1",
            "VOD_MIN_PROGRESS_PERCENT": "Zahl zwischen 0 und 100",
            "STEAM_ID_64": "genau 17 Ziffern",
            "APP_HOST": "127.0.0.1, localhost oder ::1",
            "REGAL_URL": "lokale/LAN-URL (localhost oder private IP)",
        }
        hint = hints.get(field.key, "gültige URL mit http:// oder https://")
        raise HTTPException(status_code=422, detail=f"{field.label}: erwartet {hint}.") from None
    if "\n" in v or "\r" in v or "\x00" in v:
        raise HTTPException(status_code=422, detail=f"{field.label}: Zeilenumbrüche sind nicht erlaubt.")
    return v


# ─── Endpunkte ──────────────────────────────────────────────────────────────

@router.get("", response_model=SettingsResponse, dependencies=[Depends(_require_local)])
def read_settings() -> SettingsResponse:
    return build_settings_response()


@router.put("", response_model=SettingsSaveResponse, dependencies=[Depends(_require_local)])
def save_settings(body: SettingsSaveRequest) -> SettingsSaveResponse:
    unknown = [k for k in [*body.values.keys(), *body.clear_keys] if k not in FIELDS]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unbekannte Einstellung: {unknown[0]}")

    updates: dict[str, str | None] = {}
    for key, raw in body.values.items():
        field = FIELDS[key]
        value = _validate(field, raw)
        if field.kind == "secret" and value == "":
            continue  # leeres Secret-Feld = unverändert; Entfernen nur über clear_keys
        updates[key] = value if value != "" else None
    for key in body.clear_keys:
        updates[key] = None
    if body.mark_setup_complete:
        updates["SETUP_COMPLETED"] = "true"

    if updates:
        try:
            update_env_file(app_config.ENV_FILE, updates)
        except OSError as exc:
            raise HTTPException(status_code=500, detail=f".env konnte nicht geschrieben werden: {exc}") from exc
        get_settings.cache_clear()

    warnings: list[str] = []
    for key in updates:
        field = FIELDS.get(key)
        if field and field.must_exist and updates[key]:
            if not _path_exists(updates[key] or ""):
                warnings.append(f"{field.label}: Pfad existiert (noch) nicht.")
    restart = any(FIELDS[k].restart for k in updates if k in FIELDS)
    return SettingsSaveResponse(
        saved_keys=[k for k in updates if k in FIELDS],
        restart_required=restart,
        warnings=warnings,
        settings=build_settings_response(),
    )
