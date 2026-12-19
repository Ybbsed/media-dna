import type {
  ChatResponse,
  ChatTurnPayload,
  CollectorStatus,
  CollectorsListResponse,
  DiscordImportResult,
  DiscordScope,
  DiscordStatsResponse,
  DiscoveryFeedbackStatus,
  DiscoveryFilter,
  DiscoveryMode,
  DiscoveryRecommendation,
  DiscoveryResponse,
  DnaGenerateResponse,
  DnaHistoryResponse,
  DnaLatestResponse,
  DnaWindowDays,
  BackupRunResponse,
  BackupStatusResponse,
  HealthResponse,
  ItemUpdatePayload,
  ItemUpdateResponse,
  MediaType,
  OverviewResponse,
  RadarResponse,
  RangeDays,
  ReviewResponse,
  SettingsResponse,
  SettingsSavePayload,
  SettingsSaveResponse,
  SpotifyAuthStatus,
  SyncResponse,
} from '../types/api'
import { buildMockOverview, getMockCollectors, mockSync } from './mock'

const BASE = '/api'

export interface ApiResult<T> {
  data: T
  demo: boolean
}

export interface OverviewQuery {
  days: RangeDays
  mediaType?: MediaType | null
  q?: string
  limit?: number
}

export class ApiError extends Error {
  readonly status: number
  readonly jsonBody: boolean

  constructor(message: string, status: number, jsonBody: boolean) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.jsonBody = jsonBody
  }
}

async function request<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; timeoutMs?: number; body?: BodyInit | null; contentType?: string } = {},
): Promise<T> {
  const { method = 'GET', timeoutMs = 8000, body = null, contentType } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (contentType) headers['Content-Type'] = contentType

  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body,
      signal: controller.signal,
    })
    const jsonBody = (res.headers.get('content-type') ?? '').includes('application/json')
    if (!res.ok) {
      let detail = `HTTP ${res.status} bei ${method} ${path}`
      if (jsonBody) {
        try {
          const parsed = (await res.json()) as { detail?: unknown }
          if (typeof parsed.detail === 'string' && parsed.detail.trim()) detail = parsed.detail
        } catch {
          // Fallback auf HTTP-Status
        }
      }
      throw new ApiError(detail, res.status, jsonBody)
    }
    if (!jsonBody) throw new ApiError(`Keine JSON-Antwort von ${path}`, res.status, false)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

function isBackendUnreachable(err: unknown, timeoutIsOffline: boolean): boolean {
  if (err instanceof TypeError) return true
  if (err instanceof DOMException && err.name === 'AbortError') return timeoutIsOffline
  if (err instanceof ApiError) return !err.jsonBody || [502, 503, 504].includes(err.status)
  return false
}

async function withFallback<T>(
  real: () => Promise<T>,
  mock: () => T | Promise<T>,
  timeoutIsOffline = true,
): Promise<ApiResult<T>> {
  try {
    return { data: await real(), demo: false }
  } catch (err) {
    if (isBackendUnreachable(err, timeoutIsOffline)) return { data: await mock(), demo: true }
    throw err
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof DOMException && err.name === 'AbortError') return 'Zeitüberschreitung – das Backend antwortet nicht rechtzeitig.'
  if (err instanceof Error) return err.message
  return 'Unbekannter Fehler.'
}

// ─── Endpunkte ──────────────────────────────────────────────────────────────

export const getHealth = (): Promise<HealthResponse> => request<HealthResponse>('/health', { timeoutMs: 2500 })

export const getOverview = (query: OverviewQuery): Promise<ApiResult<OverviewResponse>> => {
  const params = new URLSearchParams({ days: String(query.days) })
  if (query.mediaType) params.set('media_type', query.mediaType)
  if (query.q && query.q.trim()) params.set('q', query.q.trim())
  if (query.limit !== undefined) params.set('limit', String(query.limit))

  return withFallback(
    () => request<OverviewResponse>(`/stats/overview?${params.toString()}`, { timeoutMs: 12_000 }),
    () => buildMockOverview(query.days),
  )
}

export const getCollectors = (): Promise<ApiResult<CollectorStatus[]>> =>
  withFallback(
    async () => (await request<CollectorsListResponse>('/collectors')).collectors,
    getMockCollectors,
  )

export const syncCollector = (collectorName: string): Promise<ApiResult<SyncResponse>> =>
  withFallback(
    () => request<SyncResponse>(`/collectors/${encodeURIComponent(collectorName)}/sync`, { method: 'POST', timeoutMs: 120_000 }),
    () => mockSync(collectorName),
    false,
  )

export const getLatestDna = (): Promise<DnaLatestResponse> =>
  request<DnaLatestResponse>('/dna/latest', { timeoutMs: 6000 })

export const generateDna = (days: DnaWindowDays): Promise<DnaGenerateResponse> =>
  request<DnaGenerateResponse>(`/dna/generate?days=${days}`, { method: 'POST', timeoutMs: 90_000 })

export const getDnaHistory = (limit = 10): Promise<DnaHistoryResponse> =>
  request<DnaHistoryResponse>(`/dna/history?limit=${limit}`, { timeoutMs: 5000 })

export const getReview = (params: { year?: number | null; days?: RangeDays }): Promise<ReviewResponse> => {
  const qs = new URLSearchParams()
  if (params.year != null) qs.set('year', String(params.year))
  else qs.set('days', String(params.days ?? 0))
  return request<ReviewResponse>(`/review?${qs.toString()}`, { timeoutMs: 12_000 })
}

export const getDiscordStats = (params: { year?: number | null; scope?: DiscordScope }): Promise<DiscordStatsResponse> => {
  const qs = new URLSearchParams({ scope: params.scope ?? 'all' })
  if (params.year != null) qs.set('year', String(params.year))
  return request<DiscordStatsResponse>(`/discord/stats?${qs.toString()}`, { timeoutMs: 15_000 })
}

export const importDiscordByPath = (zipPath: string): Promise<DiscordImportResult> =>
  request<DiscordImportResult>('/discord/import', {
    method: 'POST',
    timeoutMs: 300_000,
    contentType: 'application/json',
    body: JSON.stringify({ zip_path: zipPath }),
  })

export const uploadDiscordZip = (file: File): Promise<DiscordImportResult> =>
  request<DiscordImportResult>('/discord/import-upload', {
    method: 'POST',
    timeoutMs: 300_000,
    contentType: 'application/octet-stream',
    body: file,
  })

// ─── Phase 5 Endpunkte ──────────────────────────────────────────────────────

export const getLatestDiscovery = (params?: { mode?: DiscoveryMode; mediaFilter?: DiscoveryFilter }): Promise<DiscoveryResponse> => {
  const qs = new URLSearchParams()
  if (params?.mode) qs.set('mode', params.mode)
  if (params?.mediaFilter) qs.set('media_filter', params.mediaFilter)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return request<DiscoveryResponse>(`/discovery/latest${suffix}`, { timeoutMs: 8000 })
}

export const generateDiscovery = (mode: DiscoveryMode, mediaFilter: DiscoveryFilter): Promise<DiscoveryResponse> =>
  request<DiscoveryResponse>(
    `/discovery/generate?mode=${encodeURIComponent(mode)}&media_filter=${encodeURIComponent(mediaFilter)}`,
    { method: 'POST', timeoutMs: 90_000 },
  )

export const sendDiscoveryFeedback = (
  item: DiscoveryRecommendation,
  status: DiscoveryFeedbackStatus,
): Promise<{ status: string }> =>
  request<{ status: string }>('/discovery/feedback', {
    method: 'POST',
    timeoutMs: 8000,
    contentType: 'application/json',
    body: JSON.stringify({
      media_type: item.media_type,
      title: item.title,
      creator: item.creator,
      status,
      item_data: status === 'saved' ? item : null,
    }),
  })

export const getRadar = (refresh = false): Promise<RadarResponse> =>
  request<RadarResponse>(`/radar?refresh=${refresh ? 'true' : 'false'}`, { timeoutMs: 45_000 })

export const sendChatMessage = (message: string, history: ChatTurnPayload[]): Promise<ChatResponse> =>
  request<ChatResponse>('/chat', {
    method: 'POST',
    timeoutMs: 90_000,
    contentType: 'application/json',
    body: JSON.stringify({ message, history }),
  })
export const getSpotifyStatus = (): Promise<SpotifyAuthStatus> =>
  request<SpotifyAuthStatus>('/auth/spotify/status', { timeoutMs: 4000 })


// ─── Einstellungen ──────────────────────────────────────────────────────────

export const getSettings = (): Promise<SettingsResponse> => request<SettingsResponse>('/settings', { timeoutMs: 5000 })

export const saveSettings = (payload: SettingsSavePayload): Promise<SettingsSaveResponse> =>
  request<SettingsSaveResponse>('/settings', {
    method: 'PUT',
    timeoutMs: 10_000,
    contentType: 'application/json',
    body: JSON.stringify(payload),
  })

// ??? Verlauf-Korrektur & Backup ??????????????????????????????????????????????

export const updateMediaItem = (id: number, payload: ItemUpdatePayload): Promise<ItemUpdateResponse> =>
  request<ItemUpdateResponse>(`/items/${id}`, {
    method: 'PATCH',
    timeoutMs: 10_000,
    contentType: 'application/json',
    body: JSON.stringify(payload),
  })

export const deleteMediaItem = (id: number): Promise<{ status: string; id: number; deleted_events: number }> =>
  request<{ status: string; id: number; deleted_events: number }>(`/items/${id}`, {
    method: 'DELETE',
    timeoutMs: 10_000,
  })

export const getBackupStatus = (): Promise<BackupStatusResponse> =>
  request<BackupStatusResponse>('/backup/status', { timeoutMs: 6000 })

export const runBackupNow = (): Promise<BackupRunResponse> =>
  request<BackupRunResponse>('/backup/run', { method: 'POST', timeoutMs: 30_000 })

export const EXPORT_JSON_URL = `${BASE}/export/json`
export const EXPORT_CSV_URL = `${BASE}/export/csv`
