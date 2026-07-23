/**
 * JWT storage (shared infrastructure — coordinate changes).
 *
 * Kept separate from src/auth.tsx so the axios interceptors in api/client.ts
 * can read/write tokens without importing React context (circular import).
 */

export interface Tokens {
  access_token: string
  refresh_token: string
}

const STORAGE_KEY = 'ledgerbank.tokens'

/** Fired when the session dies (refresh failed) so AuthProvider can sign out. */
export const AUTH_LOGOUT_EVENT = 'auth:logout'

export function getTokens(): Tokens | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.access_token === 'string' && typeof parsed?.refresh_token === 'string') {
      return { access_token: parsed.access_token, refresh_token: parsed.refresh_token }
    }
    return null
  } catch {
    return null
  }
}

export function setTokens(tokens: Tokens) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ access_token: tokens.access_token, refresh_token: tokens.refresh_token }),
  )
}

export function clearTokens() {
  localStorage.removeItem(STORAGE_KEY)
}
