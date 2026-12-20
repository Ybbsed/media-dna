import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  DICT,
  I18nContext,
  MEDIA_LABELS,
  getLang,
  setCurrentLang,
  type Lang,
  type TranslationKey,
} from '../lib/i18n'

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLang)

  const setLang = useCallback((next: Lang) => {
    setCurrentLang(next)
    setLangState(next)
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const t = useCallback((key: TranslationKey) => DICT[lang][key], [lang])
  const mediaLabel = useCallback(
    (m: string) => (MEDIA_LABELS[lang] as Record<string, string>)[m] ?? m,
    [lang],
  )

  return <I18nContext.Provider value={{ lang, setLang, t, mediaLabel }}>{children}</I18nContext.Provider>
}