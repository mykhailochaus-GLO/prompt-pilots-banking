/**
 * Typed API client — the frontend half of the API contract.
 *
 * Types mirror backend/app/schemas.py; endpoints mirror the FastAPI routers.
 * All monetary amounts are integer cents. Unimplemented backend endpoints
 * return HTTP 501 until the owning student implements them.
 *
 * Auth: every request carries the JWT access token from api/tokens.ts. When
 * the backend answers 401 the client silently swaps the refresh token for a
 * new pair (once, shared by all concurrent requests) and replays the request;
 * if that fails the session is cleared and an `auth:logout` event signs the
 * user out (see src/auth.tsx).
 */
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { AUTH_LOGOUT_EVENT, clearTokens, getTokens, setTokens } from './tokens'

export const api = axios.create({ baseURL: '/api' })

/** Endpoints that must never carry (or refresh) an access token. */
const AUTH_FREE_PATHS = ['/auth/login', '/auth/refresh']

const isAuthFree = (url?: string) => AUTH_FREE_PATHS.some((path) => url?.includes(path))

api.interceptors.request.use((config) => {
  const tokens = getTokens()
  if (tokens && !isAuthFree(config.url)) {
    config.headers.Authorization = `Bearer ${tokens.access_token}`
  }
  return config
})

/** In-flight refresh, so parallel 401s trigger only one /auth/refresh call. */
let refreshInFlight: Promise<string> | null = null

function runRefresh(refreshToken: string): Promise<string> {
  refreshInFlight ??= axios
    .post<TokenPair>('/api/auth/refresh', { refresh_token: refreshToken })
    .then((resp) => {
      setTokens(resp.data)
      return resp.data.access_token
    })
    .finally(() => {
      refreshInFlight = null
    })
  return refreshInFlight
}

function endSession() {
  clearTokens()
  window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT))
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined
    if (error.response?.status !== 401 || !original || original._retried || isAuthFree(original.url)) {
      return Promise.reject(error)
    }

    const tokens = getTokens()
    if (!tokens) {
      endSession()
      return Promise.reject(error)
    }

    original._retried = true
    try {
      const accessToken = await runRefresh(tokens.refresh_token)
      original.headers.Authorization = `Bearer ${accessToken}`
      return api(original)
    } catch {
      endSession()
      return Promise.reject(error)
    }
  },
)

// ---------- Types (mirror app/schemas.py) ----------

export type TransactionType = 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out'

export interface Account {
  id: number
  owner_name: string
  balance: number
  allowed_limit: number
  created_at: string
}

export interface AccountCreate {
  owner_name: string
  password: string
  initial_deposit?: number
  allowed_limit?: number
}

export interface LoginRequest {
  username: string
  password: string
  /** Deprecated — the backend derives the role from the user record. */
  role?: 'customer' | 'ops'
}

export interface TokenPair {
  access_token: string
  refresh_token: string
  token_type: string
  /** Access token lifetime in seconds. */
  expires_in: number
}

export interface LoginResponse extends TokenPair {
  role: 'customer' | 'ops'
  account: Account | null
}

export interface MeResponse {
  user_id: number
  role: 'customer' | 'ops'
  name: string
  account: Account | null
}

export interface Transaction {
  id: number
  account_id: number
  type: TransactionType
  amount: number
  counterparty_account_id: number | null
  /** Owner name of the counterparty account, resolved by the backend. */
  counterparty_name?: string | null
  created_at: string
}

export interface TransactionPage {
  items: Transaction[]
  total: number
}

export interface TransferCreate {
  from_account_id: number
  to_account_id: number
  amount: number
}

export interface TransferResult {
  from_account: Account
  to_account: Account
}

export interface OpsAccountSummary {
  account: Account
  recent_transactions: Transaction[]
}

export interface OpsOverview {
  total_accounts: number
  total_balance: number
  accounts: OpsAccountSummary[]
}

export interface OpsAccountHistory {
  account: Account
  /** Full history, oldest first. */
  transactions: Transaction[]
}

export interface SuspiciousActivityFlag {
  account_id: number
  transaction_ids: number[]
  severity: 'low' | 'medium' | 'high'
  reason: string
}

export interface AnalyzeResponse {
  flags: SuspiciousActivityFlag[]
  summary: string
}

// ---------- Shared ----------

export const getHealth = () => api.get<{ status: string }>('/health')
export const login = (body: LoginRequest) => api.post<LoginResponse>('/auth/login', body)
export const refreshTokens = (refresh_token: string) =>
  api.post<TokenPair>('/auth/refresh', { refresh_token })
export const getMe = () => api.get<MeResponse>('/auth/me')

// ---------- UC1: accounts ----------

export const createAccount = (body: AccountCreate) => api.post<Account>('/accounts', body)
export const listAccounts = () => api.get<Account[]>('/accounts')
export const getAccount = (id: number) => api.get<Account>(`/accounts/${id}`)
export const listTransferDestinations = () => api.get<Account[]>('/accounts/transfer-destinations')

// ---------- UC2: money movement ----------

export const deposit = (accountId: number, amount: number) =>
  api.post<Account>(`/accounts/${accountId}/deposit`, { amount })
export const withdraw = (accountId: number, amount: number) =>
  api.post<Account>(`/accounts/${accountId}/withdraw`, { amount })
export const transfer = (body: TransferCreate) => api.post<TransferResult>('/transfers', body)

// ---------- UC3: history ----------

/** Optional history filters — omitted keys are not sent. */
export interface TransactionFilters {
  type?: TransactionType
  /** ISO instant, inclusive lower bound. */
  date_from?: string
  /** ISO instant, inclusive upper bound. */
  date_to?: string
}

export const listTransactions = (
  accountId: number,
  limit = 50,
  offset = 0,
  filters: TransactionFilters = {},
) =>
  api.get<TransactionPage>(`/accounts/${accountId}/transactions`, {
    params: { limit, offset, ...filters },
  })

// ---------- UC4: ops ----------

export const getOpsOverview = () => api.get<OpsOverview>('/ops/overview')
export const getOpsAccountHistory = (accountId: number) =>
  api.get<OpsAccountHistory>(`/ops/accounts/${accountId}/history`)
export const analyze = (accountId?: number) =>
  api.post<AnalyzeResponse>('/ops/analyze', { account_id: accountId ?? null })

// ---------- Helpers ----------

/** Format integer cents as a currency string, e.g. 250000 -> "$2,500.00". */
export const formatCents = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
