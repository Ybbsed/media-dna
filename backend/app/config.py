from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BASE_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_host: str = "127.0.0.1"
    app_port: int = 8000
    db_path: str = "data/media_dna.db"
    backup_dir: str = "data/backups"
    backup_keep_count: int = 14
    local_ingest_token: str = "changeme-local-token"
    setup_completed: bool = False

    # Phase 1: Steam
    steam_api_key: str = ""
    steam_id_64: str = ""
    steam_ignored_appids: str = ""

    # Phase 2: ynoTV & TMDB
    ynotv_db_path: str = r"%APPDATA%\com.ynotv.app\ynotv.db"
    ynotv_pipe_prefix: str = "mpv-socket-"
    tmdb_read_access_token: str = ""
    vod_min_progress_percent: float = 25.0

    # Regal Bridge (Hoerbuecher, E-Books, Manga)
    regal_url: str = "http://127.0.0.1:8765"

    # Phase 3: Musik (Spotify Web API + ListenBrainz)
    spotify_client_id: str = ""
    spotify_client_secret: str = ""
    spotify_redirect_uri: str = "http://127.0.0.1:8000/api/auth/spotify/callback"
    listenbrainz_username: str = ""
    listenbrainz_token: str = ""

    # Phase 4-5: AI & Discovery
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    igdb_client_id: str = ""
    igdb_client_secret: str = ""
    youtube_data_api_key: str = ""

    @property
    def resolved_db_path(self) -> Path:
        p = Path(os.path.expandvars(self.db_path))
        if not p.is_absolute():
            p = BASE_DIR / p
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_backup_dir(self) -> Path:
        p = Path(os.path.expandvars(self.backup_dir))
        return p if p.is_absolute() else BASE_DIR / p

    @property
    def resolved_ynotv_db_path(self) -> Path:
        return Path(os.path.expandvars(self.ynotv_db_path))

    @property
    def data_dir(self) -> Path:
        d = BASE_DIR / "data"
        d.mkdir(parents=True, exist_ok=True)
        return d

    @property
    def frontend_dist_dir(self) -> Path:
        return BASE_DIR / "frontend" / "dist"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()