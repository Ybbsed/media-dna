from __future__ import annotations

import json
import logging
import os
import re
import sys
import threading
import time
from typing import Any

from app.collectors.base import make_event_hash
from app.collectors.ynotv_db import clean_vod_title
from app.config import get_settings
from app.db.database import db_session, get_readonly_connection
from app.db.repository import insert_event, upsert_media_item, utc_now_iso
from app.schemas.models import LiveNowInfo, NormalizedEvent, NormalizedMediaItem

logger = logging.getLogger("media_dna.ynotv_ipc")

EPISODE_RE = re.compile(r"(?:S\d{1,2}E\d{1,2}|\b\d{1,2}x\d{1,2}\b)", re.IGNORECASE)
NUMERIC_STREAM_RE = re.compile(r"(?:^|[\\/])(\d{4,12})(?:\.[a-z0-9]{2,5})?(?:\?.*)?$", re.IGNORECASE)
MIN_LIVE_TV_SESSION_SECONDS = 60
LIVE_TV_FLUSH_INTERVAL = 300


class YnoTVIpcWorker:
    """Liest zyklisch die Windows mpv Named Pipe von ynoTV und loest Xtream-IDs per PK-Cache auf."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._live_now: LiveNowInfo | None = None
        self._live_tv_session: dict[str, Any] | None = None
        self._title_cache: dict[str, tuple[str, str, str] | None] = {}
        self._source_ids: list[str] | None = None

    def start(self) -> None:
        if sys.platform != "win32":
            logger.info("ynoTV IPC Worker nur unter Windows aktiv.")
            return
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, name="ynotv-ipc-worker", daemon=True)
        self._thread.start()
        logger.info("ynoTV mpv-IPC Live-Worker gestartet.")

    def stop(self) -> None:
        self._stop_event.set()
        self._flush_live_tv_session()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def get_live_now(self) -> LiveNowInfo | None:
        with self._lock:
            return self._live_now

    def _set_live_now(self, info: LiveNowInfo | None) -> None:
        with self._lock:
            self._live_now = info

    def _find_mpv_pipes(self) -> list[str]:
        prefix = get_settings().ynotv_pipe_prefix.lower()
        try:
            entries = os.listdir(r"\\.\pipe")
        except Exception:
            return []
        matches = [
            f"\\\\.\\pipe\\{name}"
            for name in entries
            if name.lower().startswith(prefix) or name.lower() == "ynotv-mpv"
        ]
        return sorted(matches, reverse=True)

    def _resolve_numeric_stream(self, raw_title: str, path: str) -> tuple[str, str, str] | None:
        """Loest numerische Xtream-Dateinamen (z. B. 2213686.mkv) einmalig ueber PK-Index auf."""
        match = NUMERIC_STREAM_RE.search(raw_title) or NUMERIC_STREAM_RE.search(path)
        if not match:
            return None
        num_id = match.group(1)
        if num_id in self._title_cache:
            return self._title_cache[num_id]

        db_path = get_settings().resolved_ynotv_db_path
        if not db_path.exists():
            return None

        resolved: tuple[str, str, str] | None = None
        try:
            conn = get_readonly_connection(db_path)
            try:
                if self._source_ids is None:
                    self._source_ids = [
                        str(r["source_id"])
                        for r in conn.execute("SELECT source_id FROM sourcesMeta").fetchall()
                        if r["source_id"]
                    ]

                candidate_keys = [f"{sid}_{num_id}" for sid in self._source_ids] + [num_id]
                placeholders = ",".join("?" for _ in candidate_keys)

                # 1. Episode (vodEpisodes + vodSeries) via Primary Key
                row = conn.execute(
                    f"""
                    SELECT ve.season_num, ve.episode_num, ve.title AS ep_title,
                           s.title AS s_title, s.name AS s_name
                    FROM vodEpisodes ve
                    LEFT JOIN vodSeries s ON s.series_id = ve.series_id
                    WHERE ve.id IN ({placeholders})
                    LIMIT 1
                    """,
                    candidate_keys,
                ).fetchone()

                if not row:
                    row = conn.execute(
                        f"""
                        SELECT eh.season_num, eh.episode_num, eh.title AS ep_title,
                               s.title AS s_title, s.name AS s_name
                        FROM episode_history eh
                        LEFT JOIN vodSeries s ON s.series_id = eh.series_id
                        WHERE eh.episode_id IN ({placeholders})
                        LIMIT 1
                        """,
                        candidate_keys,
                    ).fetchone()

                if row:
                    base_name = row["s_title"] or row["s_name"] or row["ep_title"] or num_id
                    clean_name, _ = clean_vod_title(base_name)
                    s_num = int(row["season_num"] or 0)
                    e_num = int(row["episode_num"] or 0)
                    label = f"{clean_name} · S{s_num:02d}E{e_num:02d}" if (s_num or e_num) else clean_name
                    resolved = ("ynotv", "series", label)

                # 2. Film (vodMovies) via Primary Key
                if not resolved:
                    row = conn.execute(
                        f"SELECT title, name FROM vodMovies WHERE stream_id IN ({placeholders}) LIMIT 1",
                        candidate_keys,
                    ).fetchone()
                    if row:
                        clean_name, _ = clean_vod_title(row["title"] or row["name"] or num_id)
                        resolved = ("ynotv", "movie", clean_name)

                # 3. Live-TV Kanal (channels) via Primary Key
                if not resolved:
                    row = conn.execute(
                        f"SELECT alias, name FROM channels WHERE stream_id IN ({placeholders}) LIMIT 1",
                        candidate_keys,
                    ).fetchone()
                    if row:
                        ch_name, _ = clean_vod_title(row["alias"] or row["name"] or num_id)
                        resolved = ("ynotv", "live_tv", ch_name)
            finally:
                conn.close()
        except Exception as exc:
            logger.debug("Stream-ID %s konnte nicht aufgeloest werden: %s", num_id, exc)
            return None

        if len(self._title_cache) > 200:
            self._title_cache.clear()
        self._title_cache[num_id] = resolved
        return resolved

    def _poll_pipe_once(self, handle: Any) -> dict[int, Any] | None:
        import pywintypes
        import win32file
        import win32pipe

        props = [
            (1, "media-title"),
            (2, "pause"),
            (3, "time-pos"),
            (4, "duration"),
            (5, "path"),
            (6, "idle-active"),
        ]
        payload = "".join(
            json.dumps({"command": ["get_property", prop], "request_id": req_id}) + "\n"
            for req_id, prop in props
        ).encode("utf-8")

        try:
            win32file.WriteFile(handle, payload)
        except pywintypes.error:
            return None

        results: dict[int, Any] = {}
        buffer = b""
        deadline = time.monotonic() + 0.5

        while time.monotonic() < deadline and len(results) < len(props):
            try:
                _, avail, _ = win32pipe.PeekNamedPipe(handle, 0)
            except pywintypes.error:
                return None

            if avail > 0:
                try:
                    _, chunk = win32file.ReadFile(handle, avail)
                except pywintypes.error:
                    return None
                buffer += chunk
                while b"\n" in buffer:
                    line, buffer = buffer.split(b"\n", 1)
                    try:
                        msg = json.loads(line.decode("utf-8", errors="ignore"))
                    except Exception:
                        continue
                    req_id = msg.get("request_id")
                    if req_id is not None:
                        results[int(req_id)] = msg.get("data") if msg.get("error") == "success" else None
            else:
                time.sleep(0.03)

        return results if results else None

    def _classify_playback(self, title: str, path: str, duration: int) -> tuple[str, str, str]:
        resolved = self._resolve_numeric_stream(title, path)
        if resolved:
            return resolved

        path_l = (path or "").lower()
        title_l = (title or "").lower()
        clean_title, _ = clean_vod_title(title)

        is_stremio = any(
            marker in path_l
            for marker in ("stremio", "real-debrid", "torbox", "torrentio", "127.0.0.1:11470")
        )
        source = "stremio" if is_stremio else "ynotv"

        if duration <= 0:
            return source, "live_tv", clean_title
        if EPISODE_RE.search(title) or EPISODE_RE.search(path) or "/series/" in path_l:
            return source, "series", clean_title
        if "live" in path_l and not any(ext in path_l for ext in (".mkv", ".mp4", ".avi")):
            return source, "live_tv", clean_title
        if "episode" in title_l:
            return source, "series", clean_title
        return source, "movie", clean_title

    def _track_live_tv(self, info: LiveNowInfo | None, elapsed_sec: int) -> None:
        if info is None or info.media_type != "live_tv" or info.state != "playing":
            self._flush_live_tv_session()
            return

        title = info.title.strip()
        if not title:
            return

        if self._live_tv_session and self._live_tv_session["title"] != title:
            self._flush_live_tv_session()

        if not self._live_tv_session:
            self._live_tv_session = {
                "title": title,
                "source": info.source,
                "started_at": utc_now_iso(),
                "watched_seconds": 0,
            }

        self._live_tv_session["watched_seconds"] += elapsed_sec
        if self._live_tv_session["watched_seconds"] >= LIVE_TV_FLUSH_INTERVAL:
            self._flush_live_tv_session(keep_open=True)

    def _flush_live_tv_session(self, keep_open: bool = False) -> None:
        sess = self._live_tv_session
        if not sess:
            return
        if sess["watched_seconds"] < MIN_LIVE_TV_SESSION_SECONDS:
            if not keep_open:
                self._live_tv_session = None
            return

        title = sess["title"]
        source = sess["source"]
        ext_id = f"livetv:{make_event_hash(title.lower())[:16]}"
        watched = int(sess["watched_seconds"])
        started_at = sess["started_at"]
        ended_at = utc_now_iso()

        try:
            item = NormalizedMediaItem(
                media_type="live_tv",
                source=source,
                external_id=ext_id,
                title=title,
                genres=["Live-TV"],
                tags=[],
                metadata={"channel_name": title},
                include_in_dna=True,
            )
            ev = NormalizedEvent(
                source=source,
                external_id=ext_id,
                started_at=started_at,
                ended_at=ended_at,
                duration_seconds=watched,
                event_hash=make_event_hash(source, "livetv", ext_id, started_at),
                raw_meta={"kind": "ynotv_ipc_livetv"},
            )
            with db_session() as conn:
                item_id = upsert_media_item(conn, item)
                insert_event(conn, item_id, ev)
        except Exception as exc:
            logger.warning("Konnte Live-TV-Session nicht speichern: %s", exc)

        if keep_open:
            self._live_tv_session = {
                "title": title,
                "source": source,
                "started_at": utc_now_iso(),
                "watched_seconds": 0,
            }
        else:
            self._live_tv_session = None

    def _run_loop(self) -> None:
        import pywintypes
        import win32file

        handle = None
        last_tick = time.monotonic()

        while not self._stop_event.is_set():
            if handle is None:
                pipes = self._find_mpv_pipes()
                for pipe_path in pipes:
                    try:
                        handle = win32file.CreateFile(
                            pipe_path,
                            win32file.GENERIC_READ | win32file.GENERIC_WRITE,
                            0,
                            None,
                            win32file.OPEN_EXISTING,
                            0,
                            None,
                        )
                        logger.info("Verbunden mit ynoTV mpv-Pipe: %s", pipe_path)
                        last_tick = time.monotonic()
                        break
                    except pywintypes.error:
                        handle = None

                if handle is None:
                    self._set_live_now(None)
                    self._flush_live_tv_session()
                    self._stop_event.wait(3.0)
                    continue

            data = self._poll_pipe_once(handle)
            now_mono = time.monotonic()
            elapsed = max(1, int(round(now_mono - last_tick)))
            last_tick = now_mono

            if data is None:
                try:
                    win32file.CloseHandle(handle)
                except Exception:
                    pass
                handle = None
                self._set_live_now(None)
                self._flush_live_tv_session()
                self._stop_event.wait(2.0)
                continue

            idle_active = bool(data.get(6))
            path = str(data.get(5) or "")
            raw_title = str(data.get(1) or "").strip()

            if idle_active or (not path and not raw_title):
                self._set_live_now(None)
                self._track_live_tv(None, elapsed)
            else:
                paused = bool(data.get(2))
                pos = int(float(data.get(3) or 0))
                dur = int(float(data.get(4) or 0))
                fallback_title = raw_title or os.path.basename(path) or "ynoTV Stream"
                source, media_type, final_title = self._classify_playback(fallback_title, path, dur)

                info = LiveNowInfo(
                    source=source,
                    media_type=media_type,  # type: ignore[arg-type]
                    title=final_title,
                    state="paused" if paused else "playing",
                    position_seconds=max(0, pos),
                    duration_seconds=max(0, dur),
                )
                self._set_live_now(info)
                self._track_live_tv(info, elapsed)

            self._stop_event.wait(2.0)

        if handle is not None:
            try:
                win32file.CloseHandle(handle)
            except Exception:
                pass


ynotv_ipc_worker = YnoTVIpcWorker()