import { createContext, useContext } from 'react'
import type { MediaType } from '../types/api'
import { DE } from './locales/de'
import { EN } from './locales/en'

export type Lang = 'de' | 'en'
export type TranslationKey = keyof typeof DE

export const LANG_STORAGE_KEY = 'media_dna_lang'

let currentLang: Lang = (() => {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'en' || saved === 'de') return saved
  } catch {
    // ignore storage errors
  }
  return 'en'
})()

export function getLang(): Lang {
  return currentLang
}

export function setCurrentLang(next: Lang): void {
  currentLang = next
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, next)
  } catch {
    // ignore storage errors
  }
}

export const MEDIA_LABELS: Record<Lang, Record<MediaType, string>> = {
  de: {
    movie: 'Filme',
    series: 'Serien',
    youtube: 'YouTube',
    youtube_short: 'Shorts',
    music: 'Musik',
    game: 'Spiele',
    live_tv: 'Live-TV',
    twitch: 'Twitch',
    audiobook: 'Hörbücher',
    ebook: 'E-Books',
    manga: 'Manga',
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
    audiobook: 'Audiobooks',
    ebook: 'E-Books',
    manga: 'Manga',
  },
}

export const DICT: Record<Lang, Record<TranslationKey, string>> = {
  de: DE,
  en: EN,
}

export interface I18nContextValue {
  lang: Lang
  setLang: (next: Lang) => void
  t: (key: TranslationKey) => string
  mediaLabel: (m: string) => string
}

export const I18nContext = createContext<I18nContextValue>({
  lang: 'de',
  setLang: () => {},
  t: (key) => DE[key],
  mediaLabel: (m) => (MEDIA_LABELS.de as Record<string, string>)[m] ?? m,
})

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}