import { useCallback, useEffect, useState } from 'react'

export type Route = 'overview' | 'review' | 'chat' | 'media-dna' | 'discovery' | 'release-radar' | 'settings'

export const ROUTES: readonly Route[] = [
  'overview',
  'review',
  'chat',
  'media-dna',
  'discovery',
  'release-radar',
  'settings',
]

function parseHash(hash: string): Route {
  const key = hash.replace(/^#\/?/, '')
  if (key === 'recap' || key === 'discord') return 'review'
  return (ROUTES as readonly string[]).includes(key) ? (key as Route) : 'overview'
}

export function useHashRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash))

  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const navigate = useCallback((r: Route) => {
    window.location.hash = `/${r}`
  }, [])

  return [route, navigate]
}

export const hrefFor = (r: Route): string => `#/${r}`