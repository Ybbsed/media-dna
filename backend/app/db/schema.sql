PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS media_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_type TEXT NOT NULL CHECK (
        media_type IN ('game', 'movie', 'series', 'music', 'youtube', 'youtube_short', 'live_tv', 'twitch', 'audiobook', 'ebook', 'manga')
    ),
    source TEXT NOT NULL,
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    creator TEXT,
    release_date TEXT,
    genres_json TEXT NOT NULL DEFAULT '[]',
    tags_json TEXT NOT NULL DEFAULT '[]',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    cover_url TEXT,
    include_in_dna INTEGER NOT NULL DEFAULT 1 CHECK (include_in_dna IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (source, external_id)
);

CREATE INDEX IF NOT EXISTS idx_media_items_type ON media_items (media_type);
CREATE INDEX IF NOT EXISTS idx_media_items_source ON media_items (source);
CREATE INDEX IF NOT EXISTS idx_media_items_dna ON media_items (include_in_dna);

CREATE TABLE IF NOT EXISTS consumption_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_item_id INTEGER NOT NULL REFERENCES media_items (id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    progress_percent REAL,
    is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
    event_hash TEXT NOT NULL UNIQUE,
    raw_meta_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_events_started_at ON consumption_events (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_item_id ON consumption_events (media_item_id);
CREATE INDEX IF NOT EXISTS idx_events_source_time ON consumption_events (source, started_at DESC);

CREATE TABLE IF NOT EXISTS taste_dna_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    window_days INTEGER NOT NULL DEFAULT 30,
    long_term_json TEXT NOT NULL,
    current_phase_json TEXT NOT NULL,
    cross_media_bridges_json TEXT NOT NULL DEFAULT '[]',
    model_version TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dna_created_at ON taste_dna_snapshots (created_at DESC);

CREATE TABLE IF NOT EXISTS discovery_candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_type TEXT NOT NULL CHECK (
        media_type IN ('game', 'movie', 'series', 'music', 'youtube')
    ),
    source_api TEXT NOT NULL,
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    creator TEXT,
    release_date TEXT,
    is_upcoming INTEGER NOT NULL DEFAULT 0 CHECK (is_upcoming IN (0, 1)),
    metadata_json TEXT NOT NULL DEFAULT '{}',
    cover_url TEXT,
    dna_snapshot_id INTEGER REFERENCES taste_dna_snapshots (id) ON DELETE SET NULL,
    ai_score REAL,
    ai_bucket TEXT CHECK (ai_bucket IN ('match', 'hidden_gem', 'wildcard') OR ai_bucket IS NULL),
    ai_reason TEXT,
    fetched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (source_api, external_id)
);

CREATE INDEX IF NOT EXISTS idx_candidates_feed ON discovery_candidates (media_type, is_upcoming, ai_score DESC);
CREATE INDEX IF NOT EXISTS idx_candidates_release ON discovery_candidates (release_date);

CREATE TABLE IF NOT EXISTS user_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_id INTEGER REFERENCES discovery_candidates (id) ON DELETE SET NULL,
    media_type TEXT NOT NULL,
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('watchlist', 'already_seen', 'not_interested')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (media_type, external_id)
);

CREATE INDEX IF NOT EXISTS idx_feedback_status ON user_feedback (status);

CREATE TABLE IF NOT EXISTS collector_state (
    collector_name TEXT PRIMARY KEY,
    last_run_at TEXT,
    last_success_at TEXT,
    cursor_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'ok', 'error')),
    last_error TEXT
);