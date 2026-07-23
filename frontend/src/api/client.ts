/**
 * Typed API client — the frontend half of the API contract.
 *
 * Types mirror backend/app/schemas.py; endpoints mirror the FastAPI routers.
 * All monetary amounts are integer cents. Unimplemented backend endpoints
 * return HTTP 501 until the owning student implements them.
 */
import axios from 'axios'

export const api = axios.create({ baseURL: '/api' })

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
  role: 'customer' | 'ops'
  username: string
  password: string
}

export interface LoginResponse {
  role: 'customer' | 'ops'
  account: Account | null
}

export interface Transaction {
  id: number
  account_id: number
  type: TransactionType
  amount: number
  counterparty_account_id: number | null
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

// ---------- UC1: accounts ----------

export const createAccount = (body: AccountCreate) => api.post<Account>('/accounts', body)
export const listAccounts = () => api.get<Account[]>('/accounts')
export const getAccount = (id: number) => api.get<Account>(`/accounts/${id}`)

// ---------- UC2: money movement ----------

export const deposit = (accountId: number, amount: number) =>
  api.post<Account>(`/accounts/${accountId}/deposit`, { amount })
export const withdraw = (accountId: number, amount: number) =>
  api.post<Account>(`/accounts/${accountId}/withdraw`, { amount })
export const transfer = (body: TransferCreate) => api.post<TransferResult>('/transfers', body)

// ---------- UC3: history ----------

export const listTransactions = (accountId: number, limit = 50, offset = 0) =>
  api.get<TransactionPage>(`/accounts/${accountId}/transactions`, { params: { limit, offset } })

// ---------- UC4: ops ----------

export const getOpsOverview = () => api.get<OpsOverview>('/ops/overview')
export const analyze = (accountId?: number) =>
  api.post<AnalyzeResponse>('/ops/analyze', { account_id: accountId ?? null })

// ---------- Helpers ----------

/** Format integer cents as a currency string, e.g. 250000 -> "$2,500.00". */
export const formatCents = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
