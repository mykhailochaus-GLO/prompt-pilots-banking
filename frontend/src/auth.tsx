/**
 * Role-based user context (shared infrastructure — coordinate changes).
 *
 * Two user types, chosen on the sign-in screen. Sign-in hits
 * POST /api/auth/login, which returns a JWT access + refresh token pair; the
 * tokens live in api/tokens.ts and are attached to every request by the axios
 * interceptors in api/client.ts. The user record here is persisted in
 * localStorage alongside them.
 *  - customer: works ONLY with their own account. Pages must scope every
 *    view/action to `user.accountId` (use `useAuth()`); the backend enforces
 *    the same rule from the token.
 *  - ops: bank operations specialist, full functionality incl. /ops.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  AUTH_LOGOUT_EVENT,
  clearTokens,
  getTokens,
  setTokens,
  type Tokens,
} from './api/tokens'

export type AuthUser =
  | { role: 'ops' }
  | { role: 'customer'; accountId: number; ownerName: string }

interface AuthContextValue {
  user: AuthUser | null
  signIn: (user: AuthUser, tokens: Tokens) => void
  signOut: () => void
}

const STORAGE_KEY = 'ledgerbank.user'

const AuthContext = createContext<AuthContextValue | null>(null)

function loadStoredUser(): AuthUser | null {
  // A user record without tokens can't call the API — treat it as signed out.
  if (!getTokens()) return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed?.role === 'ops') return { role: 'ops' }
    if (parsed?.role === 'customer' && typeof parsed.accountId === 'number') {
      return { role: 'customer', accountId: parsed.accountId, ownerName: String(parsed.ownerName ?? '') }
    }
    return null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(loadStoredUser)

  const signIn = (next: AuthUser, tokens: Tokens) => {
    setTokens(tokens)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    setUser(next)
  }

  const signOut = () => {
    clearTokens()
    localStorage.removeItem(STORAGE_KEY)
    setUser(null)
  }

  // The API client fires this when a session can no longer be refreshed.
  useEffect(() => {
    const handleLogout = () => {
      localStorage.removeItem(STORAGE_KEY)
      setUser(null)
    }
    window.addEventListener(AUTH_LOGOUT_EVENT, handleLogout)
    return () => window.removeEventListener(AUTH_LOGOUT_EVENT, handleLogout)
  }, [])

  return (
    <AuthContext.Provider value={{ user, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
