/**
 * UC3 — Full transaction history.
 * Implemented per docs/plans/UC3-transaction-history.md.
 *
 * Role-aware (src/auth.tsx):
 *  - customer: sees ONLY their own history, no account picker
 *  - ops: picks any account from a dropdown
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import {
  formatCents,
  listAccounts,
  listTransactions,
  type Account,
  type Transaction,
  type TransactionFilters,
  type TransactionType,
} from '../api/client'
import { useAuth } from '../auth'
import { colors } from '../theme'

const ROWS_PER_PAGE = 10

const INCOMING: TransactionType[] = ['deposit', 'transfer_in']

const TYPE_LABELS: Record<TransactionType, string> = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
}

const isIncoming = (type: TransactionType) => INCOMING.includes(type)

/**
 * Who the money moved to/from: the counterparty's owner name, falling back to
 * the account number if the backend could not resolve a name (e.g. a closed
 * account). Deposits and withdrawals have no counterparty.
 */
function counterpartyLabel(tx: Transaction) {
  if (tx.counterparty_account_id === null) return '—'
  return tx.counterparty_name ?? `#${tx.counterparty_account_id}`
}

/** Signed, coloured amount — green `+` for money in, red `−` for money out. */
function AmountCell({ tx }: { tx: Transaction }) {
  const incoming = isIncoming(tx.type)
  return (
    <Typography
      variant="body1"
      sx={{
        fontWeight: 500,
        whiteSpace: 'nowrap',
        color: incoming ? colors.accentGreenText : colors.accentDanger,
      }}
    >
      {incoming ? '+' : '−'}
      {formatCents(tx.amount)}
    </Typography>
  )
}

/** Filter form state — `''` means "no filter". Dates are local calendar days. */
interface FilterState {
  type: TransactionType | ''
  from: string
  to: string
}

const NO_FILTERS: FilterState = { type: '', from: '', to: '' }

const hasFilters = (f: FilterState) => f.type !== '' || f.from !== '' || f.to !== ''

/** A local calendar day (yyyy-mm-dd) as an ISO instant, or undefined if unset. */
function dayToInstant(day: string, edge: 'start' | 'end') {
  if (!day) return undefined
  // No trailing Z: the browser parses this as local time, so "23 July" means
  // the user's 23rd of July, not UTC's.
  const at = new Date(`${day}T${edge === 'start' ? '00:00:00.000' : '23:59:59.999'}`)
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString()
}

function toQuery(f: FilterState): TransactionFilters {
  return {
    type: f.type === '' ? undefined : f.type,
    date_from: dayToInstant(f.from, 'start'),
    date_to: dayToInstant(f.to, 'end'),
  }
}

function FilterBar({
  value,
  onChange,
}: {
  value: FilterState
  onChange: (patch: Partial<FilterState>) => void
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 2,
        mb: 3,
      }}
    >
      <FormControl sx={{ minWidth: 200 }}>
        <InputLabel id="history-type-label">Type</InputLabel>
        <Select
          labelId="history-type-label"
          label="Type"
          value={value.type}
          onChange={(e) => onChange({ type: e.target.value as TransactionType | '' })}
        >
          <MenuItem value="">All types</MenuItem>
          {(Object.keys(TYPE_LABELS) as TransactionType[]).map((type) => (
            <MenuItem key={type} value={type}>
              {TYPE_LABELS[type]}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <TextField
        label="From"
        type="date"
        value={value.from}
        onChange={(e) => onChange({ from: e.target.value })}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <TextField
        label="To"
        type="date"
        value={value.to}
        onChange={(e) => onChange({ to: e.target.value })}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      {hasFilters(value) && (
        <Button variant="text" onClick={() => onChange(NO_FILTERS)}>
          Clear filters
        </Button>
      )}
    </Box>
  )
}

function HistoryTable({ accountId }: { accountId: number }) {
  const [items, setItems] = useState<Transaction[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [filters, setFilters] = useState<FilterState>(NO_FILTERS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Changing a filter always returns to the first page. Both updates happen in
  // one event handler, so React batches them into a single reload.
  const updateFilters = (patch: Partial<FilterState>) => {
    setFilters((current) => ({ ...current, ...patch }))
    setPage(0)
  }

  // Guards against a slow response from an earlier filter overwriting a newer one.
  const latestRequest = useRef(0)

  const load = useCallback(() => {
    const requestId = ++latestRequest.current
    setLoading(true)
    setError(null)
    listTransactions(accountId, ROWS_PER_PAGE, page * ROWS_PER_PAGE, toQuery(filters))
      .then((resp) => {
        if (requestId !== latestRequest.current) return
        setItems(resp.data.items)
        setTotal(resp.data.total)
      })
      .catch((err) => {
        if (requestId !== latestRequest.current) return
        setItems([])
        setTotal(0)
        setError(err.response?.data?.detail ?? 'Failed to load transaction history')
      })
      .finally(() => {
        if (requestId === latestRequest.current) setLoading(false)
      })
  }, [accountId, page, filters])

  useEffect(() => {
    load()
  }, [load])

  // The filter bar stays mounted through loading and error states, so a filter
  // that produced an error can always be corrected or cleared.
  return (
    <>
      <FilterBar value={filters} onChange={updateFilters} />
      {error ? (
        <Alert severity="error">{error}</Alert>
      ) : loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}>
          <CircularProgress />
        </Box>
      ) : total === 0 ? (
        <EmptyState filtered={hasFilters(filters)} onClear={() => updateFilters(NO_FILTERS)} />
      ) : (
        <HistoryCard items={items} total={total} page={page} onPageChange={setPage} />
      )}
    </>
  )
}

function EmptyState({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <Card sx={{ backgroundColor: colors.surfaceSoft, border: 'none' }}>
      <CardContent sx={{ p: 6, textAlign: 'center' }}>
        <Typography variant="h4" gutterBottom>
          {filtered ? 'No matching transactions' : 'No transactions yet'}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: filtered ? 3 : 0 }}>
          {filtered
            ? 'Nothing on this account matches the selected filters.'
            : 'Money movement on this account will show up here.'}
        </Typography>
        {filtered && (
          <Button variant="contained" onClick={onClear}>
            Clear filters
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

function HistoryCard({
  items,
  total,
  page,
  onPageChange,
}: {
  items: Transaction[]
  total: number
  page: number
  onPageChange: (page: number) => void
}) {
  return (
    <Card>
      <TableContainer>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Date</TableCell>
              <TableCell>Type</TableCell>
              <TableCell align="right">Amount</TableCell>
              <TableCell align="right">Counterparty</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((tx) => (
              <TableRow key={tx.id} hover>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {new Date(tx.created_at).toLocaleString()}
                </TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={TYPE_LABELS[tx.type]}
                    sx={{
                      color: isIncoming(tx.type) ? colors.accentGreenText : colors.accentDanger,
                      fontWeight: 500,
                    }}
                  />
                </TableCell>
                <TableCell align="right">
                  <AmountCell tx={tx} />
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary' }}>
                  {counterpartyLabel(tx)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination
        component="div"
        count={total}
        page={page}
        onPageChange={(_event, next) => onPageChange(next)}
        rowsPerPage={ROWS_PER_PAGE}
        rowsPerPageOptions={[ROWS_PER_PAGE]}
      />
    </Card>
  )
}

/** Ops view: pick any account, then browse its history. */
function AllAccountsHistoryView() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [selectedId, setSelectedId] = useState<number | ''>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listAccounts()
      .then((resp) => {
        setAccounts(resp.data)
        // Auto-select the first account so the page is never empty on load.
        if (resp.data.length > 0) setSelectedId(resp.data[0].id)
      })
      .catch((err) => setError(err.response?.data?.detail ?? 'Failed to load accounts'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <Box>
      <Typography variant="h2" sx={{ mb: 4 }}>
        Transaction History
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}>
          <CircularProgress />
        </Box>
      ) : accounts.length === 0 ? (
        !error && (
          <Card sx={{ backgroundColor: colors.surfaceSoft, border: 'none' }}>
            <CardContent sx={{ p: 6, textAlign: 'center' }}>
              <Typography variant="h4">No accounts yet</Typography>
            </CardContent>
          </Card>
        )
      ) : (
        <>
          <FormControl sx={{ mb: 3, minWidth: 320 }}>
            <InputLabel id="history-account-label">Account</InputLabel>
            <Select
              labelId="history-account-label"
              label="Account"
              value={selectedId}
              onChange={(e) => setSelectedId(Number(e.target.value))}
            >
              {accounts.map((account) => (
                <MenuItem key={account.id} value={account.id}>
                  {account.owner_name} (#{account.id})
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {/* Keyed by account: switching accounts remounts with a clean
              first page and no filters carried over. */}
          {selectedId !== '' && <HistoryTable key={selectedId} accountId={selectedId} />}
        </>
      )}
    </Box>
  )
}

/** Customer view: their own history only — no picker. */
function MyHistoryView({ accountId }: { accountId: number }) {
  return (
    <Box>
      <Typography variant="h2" sx={{ mb: 4 }}>
        My Transactions
      </Typography>
      <HistoryTable accountId={accountId} />
    </Box>
  )
}

export default function HistoryPage() {
  const { user } = useAuth()
  if (user?.role === 'customer') {
    return <MyHistoryView accountId={user.accountId} />
  }
  return <AllAccountsHistoryView />
}
