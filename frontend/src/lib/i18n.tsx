import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { MediaType } from '../types/api'

export type Lang = 'de' | 'en'

const STORAGE_KEY = 'media_dna_lang'

let currentLang: Lang = (() => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'en' || saved === 'de') return saved
  } catch {
    // ignore storage errors
  }
  return 'de'
})()

export function getLang(): Lang {
  return currentLang
}

const MEDIA_LABELS: Record<Lang, Record<MediaType, string>> = {
  de: {
    movie: 'Filme',
    series: 'Serien',
    youtube: 'YouTube',
    youtube_short: 'Shorts',
    music: 'Musik',
    game: 'Spiele',
    live_tv: 'Live-TV',
    twitch: 'Twitch',
  },
  en: {
    movie: 'Movies',
    series: 'Series',
    youtube: 'YouTube',
    youtube_short: 'Shorts',
    music: 'Music',
    game: 'Games',
    live_tv: 'Live TV',
    twitch: 'Twitch',
  },
}

const DICT = {
  de: {
    'nav.overview': 'Overview',
    'nav.review': 'Recap',
    'nav.chat': 'YannickGPT',
    'nav.media-dna': 'Media DNA',
    'nav.discovery': 'Discovery',
    'nav.release-radar': 'Release Radar',
    'nav.settings': 'Einstellungen',
    'nav.aria': 'Hauptnavigation',
    'header.range': 'Zeitraum',
    'header.demo': 'Demo-Modus',
    'header.demoTitle': 'Das Backend ist nicht erreichbar – es werden Beispieldaten angezeigt.',
    'header.sync': 'Sync',
    'header.syncing': 'Synchronisiert …',
    'header.syncFailed': 'Sync fehlgeschlagen.',
    'status.checking': 'Prüfe Backend …',
    'status.offline': 'Backend offline',
    'status.connected': 'Backend verbunden',
    'status.dbOk': 'ok',
    'status.dbDisconnected': 'getrennt',
    'lang.label': 'Sprache',
    'live.idle': 'Gerade nichts aktiv',
    'recent.empty': 'Keine Einträge für diesen Filter gefunden.',
    'recent.inRange': 'im Zeitraum',
    'recent.total': 'gesamt',
    'recent.progress': 'Fortschritt',
    'recent.shownOf': 'von',
    'recent.titlesShown': 'Titeln angezeigt',
    'recent.more': 'mehr',
    'recent.showAll': 'Alle anzeigen',
    'recent.actionsAria': 'Eintrag bearbeiten',
    'recent.editDuration': 'Dauer anpassen',
    'recent.durationLabel': 'Dauer (Minuten)',
    'recent.save': 'Speichern',
    'recent.cancel': 'Abbrechen',
    'recent.excludeDna': 'Aus Media DNA ausschließen',
    'recent.includeDna': 'In Media DNA einschließen',
    'recent.dnaExcluded': 'Nicht in DNA',
    'recent.delete': 'Eintrag löschen',
    'recent.deleteConfirm': 'Wirklich löschen? (Entfernt Titel & Sessions)',
    'recent.deleteYes': 'Ja, löschen',
    'time.never': 'noch nie',
    'time.justNow': 'gerade eben',

    // OverviewPage
    'overview.loadError': 'Die Übersicht konnte nicht geladen werden.',
    'overview.retry': 'Erneut versuchen',
    'overview.loading': 'Lade Übersicht …',
    'overview.history': 'Verlauf',
    'overview.historySuffix': '-Verlauf',
    'overview.filterAria': 'Nach Medienart filtern',
    'overview.all': 'Alle',
    'overview.resetFilter': 'Filter zurücksetzen',
    'overview.refreshFailed': 'Aktualisierung fehlgeschlagen:',
    'overview.activity': 'Aktivität',
    'overview.emptyForTypePrefix': 'Für',
    'overview.emptyForTypeSuffix': 'gibt es im gewählten Zeitraum noch keine Einträge.',
    'overview.emptyAll': 'Im gewählten Zeitraum gibt es noch keine Daten. Öffne oben „Sync“ und starte einen Collector.',
    'overview.dailyActivity': 'Tägliche Aktivität',
    'overview.hoursPerDay': 'Stunden pro Tag',
    'overview.byMediaType': 'Nach Medienart',
    'overview.titles': 'Titel',
    'overview.searchPlaceholder': 'Titel, Artist oder Kanal suchen …',
    'overview.compact': 'Kompakt (30)',
    'overview.loadAllPrefix': 'Alle',
    'overview.loadAllSuffix': 'laden',
    'overview.topTags': 'Top-Tags',

    // KpiStrip
    'kpi.totalTime': 'Gesamtzeit',
    'kpi.activeDays': 'Aktive Tage',
    'kpi.of': 'von',
    'kpi.currentStreak': 'Aktuelle Serie',
    'kpi.day': 'Tag',
    'kpi.days': 'Tage',
    'kpi.titles': 'Titel',
    'kpi.events': 'Events',

    // SyncDrawer
    'sync.title': 'Synchronisation',
    'sync.close': 'Schließen',
    'sync.demoNotice': 'Demo-Modus: Das Backend ist nicht erreichbar. „Sync“ simuliert nur den Ablauf.',
    'sync.empty': 'Keine Collectors gefunden.',
    'sync.state.idle': 'Noch nicht gelaufen',
    'sync.state.running': 'Synchronisiert …',
    'sync.state.ok': 'Erfolgreich',
    'sync.state.error': 'Fehler',
    'sync.run': 'Lauf',
    'sync.spotifyDisconnected': 'Nicht mit Spotify verbunden',
    'sync.spotifyQuota': 'Spotify Quota-Limit erreicht',
    'sync.lastSuccess': 'Zuletzt erfolgreich',
    'sync.start': 'Sync starten',
    'sync.spotifyConnect': 'Mit Spotify verbinden',
    'sync.spotifyReconnect': 'Neu verbinden',
    'sync.syncAll': 'Alle synchronisieren',

    // SettingsPage & Backup
    'settings.loadError': 'Einstellungen konnten nicht geladen werden:',
    'settings.introPrefix': 'Alle Angaben liegen lokal in der Datei',
    'settings.introSuffix': 'im Projektordner. Geheime Werte werden nach dem Speichern nie wieder angezeigt.',
    'settings.optional': 'optional',
    'settings.ytExtension': 'YouTube- & Twitch-Erweiterung',
    'settings.save': 'Änderungen speichern',
    'settings.unsaved': 'Ungespeicherte Änderungen.',
    'settings.saved': 'Gespeichert.',
    'settings.restartRequired': 'Host, Port, Datenbank oder Pipe wurden geändert – starte Media DNA neu, damit das greift.',
    'settings.spotifySaved': 'Spotify-Zugangsdaten gespeichert. Öffne oben „Sync“ und wähle „Verbinden“.',
    'backup.title': 'Datenbank, Backups & Export',
    'backup.desc': 'Lokale SQLite-Datenbank sichern oder deine gesamte Watch- & Spiel-Historie jederzeit als JSON oder CSV exportieren.',
    'backup.dbLabel': 'Datenbank',
    'backup.latestLabel': 'Letztes Backup',
    'backup.archiveLabel': 'Backup-Archiv',
    'backup.none': 'Noch kein Backup vorhanden',
    'backup.unavailable': 'Laufwerk nicht erreichbar',
    'backup.files': 'Sicherungen',
    'backup.runNow': 'Backup jetzt erstellen',
    'backup.running': 'Erstelle Backup …',
    'backup.created': 'Backup erfolgreich erstellt.',
    'backup.upToDate': 'Heutiges Backup ist bereits aktuell.',
    'backup.exportJson': 'Export JSON',
    'backup.exportCsv': 'Export CSV (Excel)',
    'backup.items': 'Titel',
    'backup.events': 'Sessions',
  },
  en: {
    'nav.overview': 'Overview',
    'nav.review': 'Recap',
    'nav.chat': 'YannickGPT',
    'nav.media-dna': 'Media DNA',
    'nav.discovery': 'Discovery',
    'nav.release-radar': 'Release Radar',
    'nav.settings': 'Settings',
    'nav.aria': 'Main navigation',
    'header.range': 'Time range',
    'header.demo': 'Demo mode',
    'header.demoTitle': 'Backend is unreachable – showing sample data.',
    'header.sync': 'Sync',
    'header.syncing': 'Syncing …',
    'header.syncFailed': 'Sync failed.',
    'status.checking': 'Checking backend …',
    'status.offline': 'Backend offline',
    'status.connected': 'Backend connected',
    'status.dbOk': 'ok',
    'status.dbDisconnected': 'disconnected',
    'lang.label': 'Language',
    'live.idle': 'Nothing active right now',
    'recent.empty': 'No entries found for this filter.',
    'recent.inRange': 'in range',
    'recent.total': 'total',
    'recent.progress': 'Progress',
    'recent.shownOf': 'of',
    'recent.titlesShown': 'titles shown',
    'recent.more': 'more',
    'recent.showAll': 'Show all',
    'recent.actionsAria': 'Edit item',
    'recent.editDuration': 'Adjust duration',
    'recent.durationLabel': 'Duration (minutes)',
    'recent.save': 'Save',
    'recent.cancel': 'Cancel',
    'recent.excludeDna': 'Exclude from Media DNA',
    'recent.includeDna': 'Include in Media DNA',
    'recent.dnaExcluded': 'Excluded from DNA',
    'recent.delete': 'Delete item',
    'recent.deleteConfirm': 'Really delete? (Removes title & sessions)',
    'recent.deleteYes': 'Yes, delete',
    'time.never': 'never',
    'time.justNow': 'just now',

    // OverviewPage
    'overview.loadError': 'Could not load overview.',
    'overview.retry': 'Try again',
    'overview.loading': 'Loading overview …',
    'overview.history': 'History',
    'overview.historySuffix': ' History',
    'overview.filterAria': 'Filter by media type',
    'overview.all': 'All',
    'overview.resetFilter': 'Reset filters',
    'overview.refreshFailed': 'Refresh failed:',
    'overview.activity': 'Activity',
    'overview.emptyForTypePrefix': 'No entries for',
    'overview.emptyForTypeSuffix': 'in the selected time range yet.',
    'overview.emptyAll': 'No data in the selected time range yet. Open "Sync" above and run a collector.',
    'overview.dailyActivity': 'Daily Activity',
    'overview.hoursPerDay': 'Hours per day',
    'overview.byMediaType': 'By Media Type',
    'overview.titles': 'titles',
    'overview.searchPlaceholder': 'Search title, artist, or channel …',
    'overview.compact': 'Compact (30)',
    'overview.loadAllPrefix': 'Load all',
    'overview.loadAllSuffix': '',
    'overview.topTags': 'Top Tags',

    // KpiStrip
    'kpi.totalTime': 'Total Time',
    'kpi.activeDays': 'Active Days',
    'kpi.of': 'of',
    'kpi.currentStreak': 'Current Streak',
    'kpi.day': 'day',
    'kpi.days': 'days',
    'kpi.titles': 'Titles',
    'kpi.events': 'Events',

    // SyncDrawer
    'sync.title': 'Synchronization',
    'sync.close': 'Close',
    'sync.demoNotice': 'Demo mode: Backend is unreachable. "Sync" only simulates the run.',
    'sync.empty': 'No collectors found.',
    'sync.state.idle': 'Not run yet',
    'sync.state.running': 'Syncing …',
    'sync.state.ok': 'Success',
    'sync.state.error': 'Error',
    'sync.run': 'Run',
    'sync.spotifyDisconnected': 'Not connected to Spotify',
    'sync.spotifyQuota': 'Spotify quota limit reached',
    'sync.lastSuccess': 'Last succeeded',
    'sync.start': 'Start sync',
    'sync.spotifyConnect': 'Connect Spotify',
    'sync.spotifyReconnect': 'Reconnect',
    'sync.syncAll': 'Sync all',

    // SettingsPage & Backup
    'settings.loadError': 'Could not load settings:',
    'settings.introPrefix': 'All settings are stored locally in the',
    'settings.introSuffix': 'file in your project folder. Secret values are never displayed again after saving.',
    'settings.optional': 'optional',
    'settings.ytExtension': 'YouTube & Twitch Extension',
    'settings.save': 'Save changes',
    'settings.unsaved': 'Unsaved changes.',
    'settings.saved': 'Saved.',
    'settings.restartRequired': 'Host, port, database, or pipe changed – restart Media DNA for this to take effect.',
    'settings.spotifySaved': 'Spotify credentials saved. Open "Sync" above and click "Connect Spotify".',
    'backup.title': 'Database, Backups & Export',
    'backup.desc': 'Back up your local SQLite database or export your full watch and gaming history as JSON or CSV anytime.',
    'backup.dbLabel': 'Database',
    'backup.latestLabel': 'Latest Backup',
    'backup.archiveLabel': 'Backup Archive',
    'backup.none': 'No backup yet',
    'backup.unavailable': 'Drive unavailable',
    'backup.files': 'backups',
    'backup.runNow': 'Create backup now',
    'backup.running': 'Creating backup …',
    'backup.created': 'Backup created successfully.',
    'backup.upToDate': "Today's backup is already up to date.",
    'backup.exportJson': 'Export JSON',
    'backup.exportCsv': 'Export CSV (Excel)',
    'backup.items': 'titles',
    'backup.events': 'sessions',
  },
} as const

export type TranslationKey = keyof typeof DICT.de

interface I18nContextValue {
  lang: Lang
  setLang: (next: Lang) => void
  t: (key: TranslationKey) => string
  mediaLabel: (m: MediaType) => string
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'de',
  setLang: () => {},
  t: (key) => DICT.de[key],
  mediaLabel: (m) => MEDIA_LABELS.de[m],
})

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(currentLang)

  const setLang = useCallback((next: Lang) => {
    currentLang = next
    setLangState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const t = useCallback((key: TranslationKey) => DICT[lang][key], [lang])
  const mediaLabel = useCallback((m: MediaType) => MEDIA_LABELS[lang][m] ?? m, [lang])

  return <I18nContext.Provider value={{ lang, setLang, t, mediaLabel }}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}