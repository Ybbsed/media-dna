/** Zufälliger, URL-sicherer Token (für die lokale YouTube-Erweiterung). */
export function generateToken(bytes = 24): string {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  let bin = ''
  for (const b of buf) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const DEFAULT_INGEST_TOKEN = 'changeme-local-token'
export const INGEST_TOKEN_KEY = 'LOCAL_INGEST_TOKEN'
