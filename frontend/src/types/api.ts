export type MediaType = 'game' | 'movie' | 'series' | 'music' | 'youtube' | 'youtube_short' | 'live_tv' | 'twitch' | 'audiobook' | 'ebook' | 'manga'
export type RangeDays = 0 | 7 | 14 | 30 | 90 | 365
export type DnaWindowDays = 14 | 30 | 60
export type DiscordScope = 'all' | 'servers' | 'dms'
export type DiscoveryMode = 'dna_match' | 'blind_spot'
export type DiscoveryFilter = 'all' | 'game' | 'movie' | 'series' | 'music' | 'youtube'
export type DiscoveryFeedbackStatus = 'saved' | 'dismissed' | 'consumed' | 'clear'

// ─── Health & Collectors ────────────────────────────────────────────────────

export interface HealthResponse {
  status: string
  db_connected: boolean
  version: string
}

export type CollectorRunStatus = 'idle' | 'running' | 'ok' | 'error'

export interface CollectorStatus {
  collector_name: string
  status: CollectorRunStatus
  last_run_at: string | null
  last_success_at: string | null
  last_error: string | null
}

export interface CollectorsListResponse {
  collectors: CollectorStatus[]
}

export interface SyncResponse {
  collector_name: string
  status: string
  items_upserted: number
  events_inserted: number
}

// ─── Dashboard Overview ─────────────────────────────────────────────────────

export interface OverviewKpis {
  total_hours: number
  active_days: number
  current_streak_days: number
  unique_titles: number
  total_events: number
  total_hours_delta_pct?: number | null
  active_days_delta?: number | null
  unique_titles_delta_pct?: number | null
  total_events_delta_pct?: number | null
}

export interface LiveNowInfo {
  source: string
  media_type: MediaType
  title: string
  state: 'playing' | 'paused'
  position_seconds: number
  duration_seconds: number
  also_playing?: LiveNowInfo[]
}

export interface MediaTypeBreakdown {
  media_type: MediaType
  hours: number
  share_percent: number
  titles_count: number
}

export interface DailyActivityPoint {
  date: string
  total_hours: number
  breakdown: Record<string, number>
}

export interface TagStat {
  tag: string
  weight: number
  sources: string[]
}

export interface RecentItemStat {
  id: number
  media_type: MediaType
  source: string
  title: string
  creator: string | null
  cover_url: string | null
  last_consumed_at: string
  duration_hours_in_range: number
  total_hours_all_time: number
  progress_percent: number | null
  include_in_dna?: boolean
  tags: string[]
}

export interface OverviewResponse {
  range_days: number
  kpis: OverviewKpis
  live_now: LiveNowInfo | null
  by_media_type: MediaTypeBreakdown[]
  daily_activity: DailyActivityPoint[]
  top_tags: TagStat[]
  recent_items: RecentItemStat[]
  hourly_heatmap?: HeatmapCell[]
}

// ─── Media DNA ──────────────────────────────────────────────────────────────

export interface DnaArchetype {
  title: string
  tagline: string
  summary: string
}

export interface DnaPillar {
  name: string
  weight: number
  description: string
  evidence: string[]
}

export interface DnaCurrentPhase {
  window_days: number
  title: string
  summary: string
  rising_themes: string[]
  fading_themes: string[]
}

export interface DnaBridgeConnection {
  media_type: string
  title: string
}

export interface DnaCrossMediaBridge {
  theme: string
  explanation: string
  connections: DnaBridgeConnection[]
}

export interface DnaBehavioralPatterns {
  completion_style: string
  binge_vs_graze: string
  blind_spots: string[]
}

export interface DnaProfile {
  archetype: DnaArchetype
  core_pillars: DnaPillar[]
  current_phase: DnaCurrentPhase
  cross_media_bridges: DnaCrossMediaBridge[]
  behavioral_patterns: DnaBehavioralPatterns
  taste_keywords: string[]
}

export interface DnaStatsSummary {
  all_time_hours: Record<string, number>
  phase_hours: Record<string, number>
  all_time_items: number
  phase_items: number
}

export interface DnaSnapshot {
  id: number
  created_at: string
  model: string
  window_days: number
  profile: DnaProfile
  stats_summary: DnaStatsSummary
}

export interface DnaLatestResponse {
  status: 'ok' | 'empty'
  snapshot: DnaSnapshot | null
}

export interface DnaGenerateResponse {
  status: string
  snapshot: DnaSnapshot
}

export interface DnaHistoryEntry {
  id: number
  created_at: string
  model: string
  window_days: number
  archetype_title: string
}

export interface DnaHistoryResponse {
  snapshots: DnaHistoryEntry[]
}

// ─── Review / Best-Of ───────────────────────────────────────────────────────

export interface ReviewSong {
  title: string
  creator: string
  cover_url: string | null
  plays: number
  hours: number
}

export interface ReviewArtist {
  artist: string
  plays: number
  hours: number
  unique_tracks: number
  cover_url: string | null
}

export interface ReviewGame {
  title: string
  cover_url: string | null
  hours: number
  sessions: number
  achievement_percent: number | null
}

export interface ReviewScreenItem {
  title: string
  cover_url: string | null
  hours: number
  views: number
  progress_percent: number | null
}

export interface ReviewYouTubeChannel {
  channel: string
  views: number
  hours: number
  unique_videos: number
}

export interface ReviewResponse {
  period_label: string
  year: number | null
  days: number
  available_years: number[]
  summary: {
    total_hours: number
    total_events: number
    unique_titles: number
    active_days: number
    longest_streak_days: number
    avg_hours_per_active_day: number
    busiest_day: { date: string; hours: number; events: number } | null
    peak_weekday: { day_index: number; label: string; hours: number } | null
    peak_hour: { hour: number; label: string; events: number } | null
  }
  by_media_type: Array<{
    media_type: MediaType
    hours: number
    share_percent: number
    events: number
    unique_titles: number
  }>
  monthly_activity: Array<{ month: string; hours: number; events: number }>
  top_songs: ReviewSong[]
  top_artists: ReviewArtist[]
  top_games: ReviewGame[]
  top_movies: ReviewScreenItem[]
  top_series: ReviewScreenItem[]
  top_youtube_channels: ReviewYouTubeChannel[]
  top_genres: Array<{ tag: string; weight: number }>
  hourly_heatmap?: HeatmapCell[]
  twitch_recap?: TwitchRecap
  cross_media_obsessions?: CrossMediaObsession[]
}

// ─── Discord Wrapped ────────────────────────────────────────────────────────

export interface DiscordImportResult {
  status: string
  username: string
  channels_imported: number
  messages_imported: number
  analytics_events: number
  has_analytics: boolean
}

export interface DiscordStatsResponse {
  imported: boolean
  year: number | null
  scope: DiscordScope
  available_years: number[]
  meta: {
    imported_at: string | null
    source_file: string | null
    username: string | null
    has_analytics: boolean
    first_message_at: string | null
    last_message_at: string | null
  } | null
  kpis?: {
    total_messages: number
    total_words: number
    avg_words_per_message: number
    total_attachments: number
    total_links: number
    active_days: number
    longest_streak_days: number
    unique_channels: number
    unique_servers: number
    night_owl_percent: number
  }
  highlights?: {
    busiest_day: { date: string; messages: number } | null
    peak_hour: { hour: number; label: string; messages: number } | null
    peak_weekday: { day_index: number; label: string; messages: number } | null
    first_message: {
      sent_at: string
      channel: string
      guild: string | null
      is_dm: boolean
      preview: string
    } | null
  }
  top_servers?: Array<{ guild_name: string; messages: number; words: number; share_percent: number }>
  top_channels?: Array<{ channel_name: string; guild_name: string | null; is_dm: boolean; messages: number; words: number }>
  top_dms?: Array<{ channel_name: string; messages: number; words: number }>
  top_emojis?: Array<{ name: string; is_custom: boolean; image_url: string | null; count: number }>
  top_words?: Array<{ word: string; count: number }>
  hourly_activity?: Array<{ hour: number; messages: number }>
  weekday_activity?: Array<{ day_index: number; label: string; messages: number }>
  monthly_activity?: Array<{ month: string; messages: number }>
  analytics?: {
    voice_joins: number
    reactions_added: number
    app_opens: number
    top_games_launched: Array<{ game: string; launches: number }>
  } | null
}

// ─── Phase 5: Discovery, Release Radar & AI Chat ────────────────────────────

export interface DiscoveryRecommendation {
  media_type: 'game' | 'movie' | 'series' | 'music' | 'youtube'
  title: string
  creator: string
  year?: string
  match_score: number
  reason: string
  based_on: string[]
  tags: string[]
  vibe: string
  cover_url: string | null
  external_url: string | null
  rating: number | null
  feedback?: string | null
  updated_at?: string
}

export interface DiscoveryBatch {
  id: number
  created_at: string
  model: string
  mode: DiscoveryMode
  media_filter: DiscoveryFilter
  intro: string
  recommendations: DiscoveryRecommendation[]
}

export interface DiscoveryResponse {
  batch: DiscoveryBatch | null
  saved: DiscoveryRecommendation[]
}

export interface RadarItem {
  media_type: 'game' | 'movie' | 'series' | 'music'
  title: string
  subtitle: string
  release_date: string | null
  display_date?: string
  status: 'upcoming' | 'recent' | 'tba'
  source_label: string
  cover_url: string | null
  url: string | null
  genre_match?: boolean
}

export interface RadarResponse {
  updated_at: string
  counts: {
    total: number
    series: number
    movie: number
    music: number
    game: number
  }
  items: RadarItem[]
}

export interface ChatToolTrace {
  tool: string
  purpose: string
  sql: string | null
  row_count: number | null
  error: string | null
}

export interface ChatTurnPayload {
  role: 'user' | 'model'
  text: string
}

export interface ChatResponse {
  answer: string
  model: string
  tools_used: ChatToolTrace[]
}
export interface SpotifyAuthStatus {
  configured: boolean
  connected: boolean
  quota_exceeded: boolean
  scope: string | null
  last_played_after_ms: number | null
}


// ─── Einstellungen / Setup ──────────────────────────────────────────────────

export type SettingKind = 'text' | 'secret' | 'path' | 'number' | 'url' | 'token'

export interface SettingField {
  key: string
  label: string
  kind: SettingKind
  help: string
  placeholder: string
  restart_required: boolean
  /** `null` bei Secrets – diese verlassen das Backend nie. */
  value: string | null
  has_value: boolean
  masked: string | null
  path_exists: boolean | null
  path_must_exist: boolean
}

export interface SettingGroup {
  id: string
  title: string
  description: string
  optional: boolean
  fields: SettingField[]
}

export interface SettingsResponse {
  setup_required: boolean
  env_file_exists: boolean
  groups: SettingGroup[]
}

export interface SettingsSavePayload {
  values: Record<string, string>
  clear_keys: string[]
  mark_setup_complete: boolean
}

export interface SettingsSaveResponse {
  saved_keys: string[]
  restart_required: boolean
  warnings: string[]
  settings: SettingsResponse
}

export interface BackupLatestInfo {
  filename: string
  path: string
  size_mb: number
  modified_at: string
  age_hours: number
}

export interface BackupDbInfo {
  path: string
  size_mb: number
  media_items: number
  events: number
}

export interface BackupStatusResponse {
  available: boolean
  backup_dir: string
  count: number
  latest: BackupLatestInfo | null
  db: BackupDbInfo
}

export interface BackupRunResponse {
  status: 'created' | 'up_to_date' | 'skipped'
  path: string | null
  size_mb?: number
  pruned?: number
  total_backups?: number
  reason?: string
}

export interface ItemUpdatePayload {
  include_in_dna?: boolean
  target_minutes?: number
  range_days?: number
}

export interface ItemUpdateResponse {
  status: string
  id: number
  include_in_dna: boolean
  updated_events: number
  total_seconds: number
}

export interface HeatmapCell {
  weekday: number
  hour: number
  hours: number
  events: number
  top_media_type?: MediaType | null
}

export interface TwitchRecapLongestSession {
  streamer: string
  title: string
  category: string | null
  hours: number
  date: string
}

export interface TwitchRecapStreamer {
  streamer: string
  hours: number
  sessions: number
  cover_url: string | null
  top_category: string | null
}

export interface TwitchRecapCategory {
  category: string
  hours: number
  sessions: number
  streamers_count: number
}

export interface TwitchRecap {
  total_hours: number
  total_sessions: number
  unique_streamers: number
  unique_categories: number
  longest_session: TwitchRecapLongestSession | null
  top_streamers: TwitchRecapStreamer[]
  top_categories: TwitchRecapCategory[]
}

export interface CrossMediaBreakdown {
  media_type: MediaType
  hours: number
  events: number
}

export interface CrossMediaObsession {
  subject: string
  cover_url: string | null
  score: number
  total_hours: number
  total_events: number
  media_count: number
  breakdown: CrossMediaBreakdown[]
}
