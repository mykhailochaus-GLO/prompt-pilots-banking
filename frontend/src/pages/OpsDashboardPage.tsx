/**
 * UC4 — Bank ops analyst dashboard with Claude-powered analysis.
 * Real-time view of all accounts + suspicious activity detection.
 */
import { useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Typography,
} from '@mui/material'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { formatCents, getOpsAccountHistory, getOpsOverview } from '../api/client'
import type { OpsAccountHistory, OpsOverview, Transaction } from '../api/client'

const isCredit = (tx: Transaction) => tx.type === 'deposit' || tx.type === 'transfer_in'

/** Drill-down modal: full history + per-account dashboard for one account. */
function AccountDetailDialog({ accountId, onClose }: { accountId: number; onClose: () => void }) {
  const [history, setHistory] = useState<OpsAccountHistory | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getOpsAccountHistory(accountId)
      .then(res => {
        if (!cancelled) setHistory(res.data)
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.response?.data?.detail ?? 'Failed to fetch account history')
      })
    return () => {
      cancelled = true
    }
  }, [accountId])

  // Walk the history oldest-first, tracking the running balance after each
  // transaction (starting balance = current balance minus the net of all).
  const rows = (() => {
    if (!history) return []
    const netChange = history.transactions.reduce(
      (sum, tx) => sum + (isCredit(tx) ? tx.amount : -tx.amount),
      0,
    )
    let running = history.account.balance - netChange
    return history.transactions.map(tx => {
      running += isCredit(tx) ? tx.amount : -tx.amount
      return { tx, balance: running }
    })
  })()

  const chartData = rows.map(({ tx, balance }) => ({
    date: new Date(tx.created_at).toLocaleString('en-US', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
    balance,
  }))

  const totalIn = rows.reduce((sum, { tx }) => sum + (isCredit(tx) ? tx.amount : 0), 0)
  const totalOut = rows.reduce((sum, { tx }) => sum + (isCredit(tx) ? 0 : tx.amount), 0)

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h6" component="span" sx={{ fontWeight: 600 }}>
            {history ? history.account.owner_name : 'Account'}
          </Typography>
          <Typography variant="caption" color="textSecondary" sx={{ ml: 1 }}>
            ID: {accountId}
          </Typography>
        </Box>
        <Button onClick={onClose}>Close</Button>
      </DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!history && !error && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress />
          </Box>
        )}
        {history && (
          <>
            {/* Per-account stat tiles */}
            <Box
              sx={{
                mb: 3,
                display: 'grid',
                gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
                gap: 2,
              }}
            >
              <Card sx={{ bgcolor: '#f4f4f4' }}>
                <CardContent>
                  <Typography variant="caption" color="textSecondary">
                    Balance
                  </Typography>
                  <Typography variant="h6">{formatCents(history.account.balance)}</Typography>
                </CardContent>
              </Card>
              <Card sx={{ bgcolor: '#f4f4f4' }}>
                <CardContent>
                  <Typography variant="caption" color="textSecondary">
                    Transactions
                  </Typography>
                  <Typography variant="h6">{history.transactions.length}</Typography>
                </CardContent>
              </Card>
              <Card sx={{ bgcolor: '#f4f4f4' }}>
                <CardContent>
                  <Typography variant="caption" color="textSecondary">
                    Money In
                  </Typography>
                  <Typography variant="h6" sx={{ color: '#006400' }}>
                    +{formatCents(totalIn)}
                  </Typography>
                </CardContent>
              </Card>
              <Card sx={{ bgcolor: '#f4f4f4' }}>
                <CardContent>
                  <Typography variant="caption" color="textSecondary">
                    Money Out
                  </Typography>
                  <Typography variant="h6" sx={{ color: '#8b0000' }}>
                    -{formatCents(totalOut)}
                  </Typography>
                </CardContent>
              </Card>
            </Box>

            {/* Balance over time */}
            {chartData.length > 0 && (
              <Card sx={{ mb: 3 }}>
                <CardContent>
                  <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 600 }}>
                    Balance Over Time
                  </Typography>
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={chartData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" tick={{ fontSize: 12 }} angle={-45} textAnchor="end" height={70} />
                      <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => formatCents(Number(v))} width={90} />
                      <Tooltip
                        formatter={(value) => formatCents(Number(value))}
                        labelFormatter={(label) => `Time: ${label}`}
                        contentStyle={{ backgroundColor: '#f4f4f4', border: '1px solid #ccc' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="balance"
                        stroke="#494fdf"
                        dot={{ fill: '#494fdf', r: 3 }}
                        activeDot={{ r: 5 }}
                        name="Balance"
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}

            {/* Full history, newest first */}
            <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 600 }}>
              Transaction History
            </Typography>
            <TableContainer component={Card}>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: '#f4f4f4' }}>
                    <TableCell sx={{ fontWeight: 600 }}>Date/Time</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>Type</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>Amount</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>Balance After</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>Counterparty</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.length > 0 ? (
                    [...rows].reverse().map(({ tx, balance }) => (
                      <TableRow key={tx.id}>
                        <TableCell>
                          {new Date(tx.created_at).toLocaleString('en-US', {
                            year: 'numeric',
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={tx.type.replace('_', ' ')}
                            size="small"
                            variant="outlined"
                            sx={{ color: isCredit(tx) ? '#006400' : '#8b0000' }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 600, color: isCredit(tx) ? '#006400' : '#8b0000' }}
                          >
                            {isCredit(tx) ? '+' : '-'}
                            {formatCents(tx.amount)}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">{formatCents(balance)}</TableCell>
                        <TableCell>
                          {tx.counterparty_account_id != null ? `Account ${tx.counterparty_account_id}` : '—'}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} align="center">
                        <Typography variant="body2" color="textSecondary" sx={{ py: 2 }}>
                          No transactions
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

type SortField = 'account' | 'date' | 'amount' | 'type'
type SortOrder = 'asc' | 'desc'
type AccountSortField = 'name' | 'balance'

export default function OpsDashboardPage() {
  const [overview, setOverview] = useState<OpsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sortField, setSortField] = useState<SortField>('date')
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc')
  const [filterAccount, setFilterAccount] = useState<number | string>('')
  const [filterType, setFilterType] = useState<string>('')
  const [accountSortField, setAccountSortField] = useState<AccountSortField>('name')
  const [accountSortOrder, setAccountSortOrder] = useState<SortOrder>('asc')
  const [chartAccountFilter, setChartAccountFilter] = useState<number | string>('')
  const [detailAccountId, setDetailAccountId] = useState<number | null>(null)

  // Fetch overview on mount and poll every 5 seconds
  useEffect(() => {
    const fetchOverview = async () => {
      try {
        const res = await getOpsOverview()
        setOverview(res.data)
        setError(null)
      } catch (err: any) {
        setError(err.response?.data?.detail ?? 'Failed to fetch overview')
      } finally {
        setLoading(false)
      }
    }

    fetchOverview()
    const interval = setInterval(fetchOverview, 5000)
    return () => clearInterval(interval)
  }, [])

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortOrder('desc')
    }
  }

  const handleAccountSort = (field: AccountSortField) => {
    if (accountSortField === field) {
      setAccountSortOrder(accountSortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setAccountSortField(field)
      setAccountSortOrder('asc')
    }
  }

  const sortedAccounts = (() => {
    if (!overview) return []
    const accounts = [...overview.accounts]
    return accounts.sort((a, b) => {
      let aVal: number | string = 0
      let bVal: number | string = 0

      if (accountSortField === 'name') {
        aVal = a.account.owner_name.toLowerCase()
        bVal = b.account.owner_name.toLowerCase()
      } else if (accountSortField === 'balance') {
        aVal = a.account.balance
        bVal = b.account.balance
      }

      if (accountSortOrder === 'asc') {
        return aVal < bVal ? -1 : aVal > bVal ? 1 : 0
      } else {
        return aVal > bVal ? -1 : aVal < bVal ? 1 : 0
      }
    })
  })()

  const balanceHistory = (() => {
    if (!overview) return []

    // Collect all transactions with their account info and starting balance
    const allTxs: Array<{
      tx: Transaction
      accountId: number
    }> = []

    // Calculate starting balance for each account (before recent transactions)
    const startingBalances = new Map<number, number>()

    overview.accounts.forEach(acc => {
      // Current balance = starting balance + net change from recent transactions
      // So: starting balance = current balance - net change
      let netChange = 0
      acc.recent_transactions.forEach(tx => {
        if (tx.type === 'deposit' || tx.type === 'transfer_in') {
          netChange += tx.amount
        } else {
          netChange -= tx.amount
        }
      })
      startingBalances.set(acc.account.id, acc.account.balance - netChange)

      acc.recent_transactions.forEach(tx => {
        allTxs.push({ tx, accountId: acc.account.id })
      })
    })

    // Sort by timestamp (oldest first)
    allTxs.sort((a, b) => new Date(a.tx.created_at).getTime() - new Date(b.tx.created_at).getTime())

    // Calculate cumulative balance over time starting from the calculated starting balance
    const history: Array<{
      timestamp: string
      date: string
      balance: number
    }> = []

    // Track balance per account as we go through transactions
    const balanceByAccount = new Map(startingBalances)

    allTxs.forEach(({ tx, accountId }) => {
      // Apply this transaction
      const currentBalance = balanceByAccount.get(accountId) || 0
      if (tx.type === 'deposit' || tx.type === 'transfer_in') {
        balanceByAccount.set(accountId, currentBalance + tx.amount)
      } else {
        balanceByAccount.set(accountId, currentBalance - tx.amount)
      }

      // Calculate balance based on filter
      let displayBalance: number
      if (chartAccountFilter) {
        // Show balance for specific account
        displayBalance = balanceByAccount.get(Number(chartAccountFilter)) || 0
      } else {
        // Show total balance across all accounts
        displayBalance = Array.from(balanceByAccount.values()).reduce((a, b) => a + b, 0)
      }

      const timestamp = new Date(tx.created_at).toISOString()

      history.push({
        timestamp,
        date: new Date(timestamp).toLocaleString('en-US', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        balance: displayBalance,
      })
    })

    return history
  })()

  const getAllTransactions = (): Array<Transaction & { account_name: string; account_id: number }> => {
    if (!overview) return []
    const allTxs: Array<Transaction & { account_name: string; account_id: number }> = []
    overview.accounts.forEach(acc => {
      acc.recent_transactions.forEach(tx => {
        allTxs.push({
          ...tx,
          account_name: acc.account.owner_name,
          account_id: acc.account.id,
        })
      })
    })
    return allTxs
  }

  const filteredAndSortedTransactions = (() => {
    let txs = getAllTransactions()

    // Apply filters
    if (filterAccount) {
      txs = txs.filter(tx => tx.account_id === Number(filterAccount))
    }
    if (filterType) {
      txs = txs.filter(tx => tx.type === filterType)
    }

    // Sort
    return txs.sort((a, b) => {
      let aVal: number | string = 0
      let bVal: number | string = 0

      if (sortField === 'account') {
        aVal = a.account_name.toLowerCase()
        bVal = b.account_name.toLowerCase()
      } else if (sortField === 'date') {
        aVal = new Date(a.created_at).getTime()
        bVal = new Date(b.created_at).getTime()
      } else if (sortField === 'amount') {
        aVal = a.amount
        bVal = b.amount
      } else if (sortField === 'type') {
        aVal = a.type.toLowerCase()
        bVal = b.type.toLowerCase()
      }

      if (sortOrder === 'asc') {
        return aVal < bVal ? -1 : aVal > bVal ? 1 : 0
      } else {
        return aVal > bVal ? -1 : aVal < bVal ? 1 : 0
      }
    })
  })()


  if (loading) return <CircularProgress />

  return (
    <Box sx={{ py: 4 }}>
      {/* Stat tiles */}
      <Box
        sx={{
          mb: 4,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' },
          gap: 2,
        }}
      >
        <Card sx={{ bgcolor: '#f4f4f4' }}>
          <CardContent>
            <Typography color="textSecondary" gutterBottom>
              Total Accounts
            </Typography>
            <Typography variant="h4">{overview?.total_accounts ?? 0}</Typography>
          </CardContent>
        </Card>
        <Card sx={{ bgcolor: '#f4f4f4' }}>
          <CardContent>
            <Typography color="textSecondary" gutterBottom>
              Total Balance
            </Typography>
            <Typography variant="h4">{formatCents(overview?.total_balance ?? 0)}</Typography>
          </CardContent>
        </Card>
      </Box>

      {/* Errors */}
      {error && (
        <Alert severity={error.includes('not configured') ? 'warning' : 'error'} sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {/* Accounts Table */}
      <Typography variant="h5" sx={{ fontWeight: 600 }}>
        Accounts Summary
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
        Click an account to see its full history and dashboard.
      </Typography>
      <TableContainer component={Card} sx={{ mb: 4 }}>
        <Table>
          <TableHead>
            <TableRow sx={{ bgcolor: '#f4f4f4' }}>
              <TableCell sx={{ fontWeight: 600 }}>
                <TableSortLabel
                  active={accountSortField === 'name'}
                  direction={accountSortField === 'name' ? accountSortOrder : 'asc'}
                  onClick={() => handleAccountSort('name')}
                >
                  Account
                </TableSortLabel>
              </TableCell>
              <TableCell align="right" sx={{ fontWeight: 600 }}>
                <TableSortLabel
                  active={accountSortField === 'balance'}
                  direction={accountSortField === 'balance' ? accountSortOrder : 'asc'}
                  onClick={() => handleAccountSort('balance')}
                >
                  Balance
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Recent Activity</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedAccounts.map(acc => (
              <TableRow
                key={acc.account.id}
                hover
                onClick={() => setDetailAccountId(acc.account.id)}
                sx={{ cursor: 'pointer' }}
              >
                <TableCell>
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {acc.account.owner_name}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      ID: {acc.account.id}
                    </Typography>
                  </Box>
                </TableCell>
                <TableCell align="right">
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {formatCents(acc.account.balance)}
                  </Typography>
                </TableCell>
                <TableCell>
                  {acc.recent_transactions.length > 0 ? (
                    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                      {acc.recent_transactions.slice(0, 3).map(tx => (
                        <Chip
                          key={tx.id}
                          label={`${tx.type === 'deposit' || tx.type === 'transfer_in' ? '+' : '-'}${formatCents(tx.amount)}`}
                          size="small"
                          variant="outlined"
                          sx={{
                            fontSize: '0.75rem',
                            color:
                              tx.type === 'deposit' || tx.type === 'transfer_in'
                                ? '#006400'
                                : '#8b0000',
                          }}
                        />
                      ))}
                      {acc.recent_transactions.length > 3 && (
                        <Typography variant="caption" sx={{ alignSelf: 'center' }}>
                          +{acc.recent_transactions.length - 3}
                        </Typography>
                      )}
                    </Box>
                  ) : (
                    <Typography variant="caption" color="textSecondary">
                      No transactions
                    </Typography>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Balance Over Time Chart */}
      {balanceHistory.length > 0 && (
        <Card sx={{ mb: 4, mt: 4 }}>
          <CardContent>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 600 }}>
                {chartAccountFilter
                  ? `${overview?.accounts.find(a => a.account.id === Number(chartAccountFilter))?.account.owner_name}'s Balance Over Time`
                  : 'Total Balance Over Time'}
              </Typography>
              <FormControl sx={{ minWidth: 200 }}>
                <InputLabel>Select Account</InputLabel>
                <Select
                  value={chartAccountFilter}
                  onChange={(e) => setChartAccountFilter(e.target.value)}
                  label="Select Account"
                >
                  <MenuItem value="">All Accounts (Total)</MenuItem>
                  {overview?.accounts.map(acc => (
                    <MenuItem key={acc.account.id} value={acc.account.id}>
                      {acc.account.owner_name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={balanceHistory} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12 }}
                  angle={-45}
                  textAnchor="end"
                  height={80}
                />
                <YAxis
                  tick={{ fontSize: 12 }}
                  label={{ value: 'Balance (cents)', angle: -90, position: 'insideLeft' }}
                />
                <Tooltip
                  formatter={(value) => formatCents(Number(value))}
                  labelFormatter={(label) => `Time: ${label}`}
                  contentStyle={{ backgroundColor: '#f4f4f4', border: '1px solid #ccc' }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="balance"
                  stroke="#494fdf"
                  dot={{ fill: '#494fdf', r: 4 }}
                  activeDot={{ r: 6 }}
                  name={
                    chartAccountFilter
                      ? `${overview?.accounts.find(a => a.account.id === Number(chartAccountFilter))?.account.owner_name}'s Balance`
                      : 'Total Balance'
                  }
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Transaction List */}
      <Typography variant="h5" sx={{ mb: 2, fontWeight: 600 }}>
        All Transactions
      </Typography>

      {/* Filters */}
      <Box sx={{ mb: 3, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        <FormControl sx={{ minWidth: 200 }}>
          <InputLabel>Filter by Account</InputLabel>
          <Select
            value={filterAccount}
            onChange={(e) => setFilterAccount(e.target.value)}
            label="Filter by Account"
          >
            <MenuItem value="">All Accounts</MenuItem>
            {overview?.accounts.map(acc => (
              <MenuItem key={acc.account.id} value={acc.account.id}>
                {acc.account.owner_name} (ID: {acc.account.id})
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl sx={{ minWidth: 200 }}>
          <InputLabel>Filter by Type</InputLabel>
          <Select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            label="Filter by Type"
          >
            <MenuItem value="">All Types</MenuItem>
            <MenuItem value="deposit">Deposit</MenuItem>
            <MenuItem value="withdrawal">Withdrawal</MenuItem>
            <MenuItem value="transfer_in">Transfer In</MenuItem>
            <MenuItem value="transfer_out">Transfer Out</MenuItem>
          </Select>
        </FormControl>
      </Box>

      <TableContainer component={Card}>
        <Table>
          <TableHead>
            <TableRow sx={{ bgcolor: '#f4f4f4' }}>
              <TableCell sx={{ fontWeight: 600 }}>
                <TableSortLabel
                  active={sortField === 'account'}
                  direction={sortField === 'account' ? sortOrder : 'asc'}
                  onClick={() => handleSort('account')}
                >
                  Account
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ fontWeight: 600 }}>
                <TableSortLabel
                  active={sortField === 'type'}
                  direction={sortField === 'type' ? sortOrder : 'asc'}
                  onClick={() => handleSort('type')}
                >
                  Type
                </TableSortLabel>
              </TableCell>
              <TableCell align="right" sx={{ fontWeight: 600 }}>
                <TableSortLabel
                  active={sortField === 'amount'}
                  direction={sortField === 'amount' ? sortOrder : 'asc'}
                  onClick={() => handleSort('amount')}
                >
                  Amount
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ fontWeight: 600 }}>
                <TableSortLabel
                  active={sortField === 'date'}
                  direction={sortField === 'date' ? sortOrder : 'asc'}
                  onClick={() => handleSort('date')}
                >
                  Date/Time
                </TableSortLabel>
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredAndSortedTransactions.length > 0 ? (
              filteredAndSortedTransactions.map(tx => (
                <TableRow key={tx.id}>
                  <TableCell>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {tx.account_name}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        ID: {tx.account_id}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={tx.type.replace('_', ' ')}
                      size="small"
                      variant="outlined"
                      sx={{
                        color:
                          tx.type === 'deposit' || tx.type === 'transfer_in'
                            ? '#006400'
                            : '#8b0000',
                      }}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 600,
                        color:
                          tx.type === 'deposit' || tx.type === 'transfer_in'
                            ? '#006400'
                            : '#8b0000',
                      }}
                    >
                      {tx.type === 'deposit' || tx.type === 'transfer_in' ? '+' : '-'}
                      {formatCents(tx.amount)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {new Date(tx.created_at).toLocaleString('en-US', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </Typography>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} align="center">
                  <Typography variant="body2" color="textSecondary" sx={{ py: 2 }}>
                    No transactions
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Account drill-down */}
      {detailAccountId !== null && (
        <AccountDetailDialog accountId={detailAccountId} onClose={() => setDetailAccountId(null)} />
      )}
    </Box>
  )
}
