/**
 * Role-based user context (shared infrastructure — coordinate changes).
 *
 * Two user types, chosen on the sign-in screen (no passwords — demo-grade
 * persona selection, persisted in localStorage):
 *  - customer: works ONLY with their own account. Pages must scope every
 *    view/action to `user.accountId` (use `useAuth()`).
 *  - ops: bank operations specialist, full functionality incl. /ops.
 */
import { createContext, useContext, useState, type ReactNode } from 'react'

export type AuthUser =
  | { role: 'ops' }
  | { role: 'customer'; accountId: number; ownerName: string }

interface AuthContextValue {
  user: AuthUser | null
  signIn: (user: AuthUser) => void
  signOut: () => void
}

const STORAGE_KEY = 'ledgerbank.user'

const AuthContext = createContext<AuthContextValue | null>(null)

function loadStoredUser(): AuthUser | null {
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

  const signIn = (next: AuthUser) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    setUser(next)
  }

  const signOut = () => {
    localStorage.removeItem(STORAGE_KEY)
    setUser(null)
  }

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
