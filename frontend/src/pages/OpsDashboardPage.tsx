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
import RefreshIcon from '@mui/icons-material/Refresh'
import { analyze, formatCents, getOpsOverview } from '../api/client'
import type { Account, AnalyzeResponse, OpsOverview, Transaction } from '../api/client'
import AccountDetailDialog from '../components/AccountDetailDialog'

type SortField = 'account' | 'date' | 'amount' | 'type'
type SortOrder = 'asc' | 'desc'
type AccountSortField = 'name' | 'balance'

export default function OpsDashboardPage() {
  const [overview, setOverview] = useState<OpsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysisResult, setAnalysisResult] = useState<AnalyzeResponse | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [sortField, setSortField] = useState<SortField>('date')
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc')
  const [filterAccount, setFilterAccount] = useState<number | string>('')
  const [filterType, setFilterType] = useState<string>('')
  const [accountSortField, setAccountSortField] = useState<AccountSortField>('name')
  const [accountSortOrder, setAccountSortOrder] = useState<SortOrder>('asc')
  const [chartAccountFilter, setChartAccountFilter] = useState<number | string>('')
  const [detailAccount, setDetailAccount] = useState<Account | null>(null)

  // Fetch overview on mount and poll every 5 seconds
  useEffect(() => {
    const fetchOverview = async () => {
      try {
        const res = await getOpsOverview()
        setOverview(res.data)
        setLastUpdated(new Date())
        setError(null)
      } catch (err: any) {
        let message = 'Failed to fetch overview'
        const detail = err.response?.data?.detail
        if (typeof detail === 'string') {
          message = detail
        } else if (detail && !Array.isArray(detail)) {
          message = JSON.stringify(detail)
        }
        setError(message)
      } finally {
        setLoading(false)
        setIsRefreshing(false)
      }
    }

    fetchOverview()
    const interval = setInterval(fetchOverview, 5000)
    return () => clearInterval(interval)
  }, [])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      const res = await getOpsOverview()
      setOverview(res.data)
      setLastUpdated(new Date())
      setError(null)
    } catch (err: any) {
      let message = 'Failed to fetch overview'
      const detail = err.response?.data?.detail
      if (typeof detail === 'string') {
        message = detail
      } else if (detail && !Array.isArray(detail)) {
        message = JSON.stringify(detail)
      }
      setError(message)
    } finally {
      setIsRefreshing(false)
    }
  }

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

  const handleAnalyze = async () => {
    setAnalyzing(true)
    try {
      const res = await analyze()
      setAnalysisResult(res.data)
    } catch (err: any) {
      if (err.response?.status === 503) {
        setError('Claude API key not configured. Set ANTHROPIC_API_KEY in backend/.env')
      } else {
        setError(err.response?.data?.detail ?? 'Analysis failed')
      }
    } finally {
      setAnalyzing(false)
    }
  }

  const getBalanceChange = (hours: number) => {
    if (!overview || balanceHistory.length === 0) return 0

    const now = new Date()
    const cutoff = new Date(now.getTime() - hours * 60 * 60 * 1000)

    // Find the earliest balance in the history within the time window
    let balanceAtCutoff = balanceHistory[0]?.balance ?? 0
    for (const entry of balanceHistory) {
      const entryTime = new Date(entry.timestamp)
      if (entryTime >= cutoff) {
        balanceAtCutoff = entry.balance
        break
      }
    }

    // Current balance is the last entry
    const currentBalance = balanceHistory[balanceHistory.length - 1]?.balance ?? 0
    return currentBalance - balanceAtCutoff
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
      {/* Header with timestamp and refresh button */}
      <Box
        sx={{
          mb: 4,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Box>
          <Typography variant="body2" color="textSecondary">
            Data captured:
          </Typography>
          <Typography variant="h6">
            {lastUpdated ? lastUpdated.toLocaleString('en-US', {
              month: '2-digit',
              day: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true,
            }) : 'Loading...'}
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<RefreshIcon />}
          onClick={handleRefresh}
          disabled={isRefreshing}
          sx={{
            borderRadius: 2,
            height: 48,
            px: 2,
            bgcolor: '#000',
            color: '#fff',
            '&:hover': { bgcolor: '#191c1f' },
          }}
        >
          {isRefreshing ? 'Refreshing...' : 'Refresh'}
        </Button>
      </Box>

      {/* Stat tiles */}
      <Box
        sx={{
          mb: 4,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr 1fr 1fr' },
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
        <Card sx={{ bgcolor: '#f4f4f4' }}>
          <CardContent>
            <Typography color="textSecondary" gutterBottom>
              Balance Change (24h)
            </Typography>
            <Typography
              variant="h4"
              sx={{
                color: getBalanceChange(24) >= 0 ? '#006400' : '#8b0000',
              }}
            >
              {getBalanceChange(24) >= 0 ? '+' : '-'}
              {formatCents(Math.abs(getBalanceChange(24)))}
            </Typography>
          </CardContent>
        </Card>
        <Card sx={{ bgcolor: '#f4f4f4' }}>
          <CardContent>
            <Typography color="textSecondary" gutterBottom>
              Balance Change (7d)
            </Typography>
            <Typography
              variant="h4"
              sx={{
                color: getBalanceChange(168) >= 0 ? '#006400' : '#8b0000',
              }}
            >
              {getBalanceChange(168) >= 0 ? '+' : '-'}
              {formatCents(Math.abs(getBalanceChange(168)))}
            </Typography>
          </CardContent>
        </Card>
      </Box>

      {/* Analyze Button */}
      <Box sx={{ mb: 3 }}>
        <Button
          variant="contained"
          onClick={handleAnalyze}
          disabled={analyzing}
          sx={{
            borderRadius: 9999,
            height: 48,
            px: 3,
            bgcolor: '#000',
            color: '#fff',
            '&:hover': { bgcolor: '#191c1f' },
          }}
        >
          {analyzing ? (
            <>
              <CircularProgress size={20} sx={{ mr: 1, color: 'inherit' }} />
              Claude is reviewing transactions…
            </>
          ) : (
            'Analyze with Claude'
          )}
        </Button>
      </Box>

      {/* Errors */}
      {error && (
        <Alert severity={error.includes('not configured') ? 'warning' : 'error'} sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {/* Analysis Summary */}
      {analysisResult?.summary && (
        <Alert severity="info" sx={{ mb: 3 }}>
          {analysisResult.summary}
        </Alert>
      )}

      {/* Flagged items */}
      {analysisResult && analysisResult.flags.length > 0 && (
        <Box sx={{ mb: 4 }}>
          <Typography variant="h5" sx={{ mb: 2 }}>
            Suspicious Activity Flags
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' },
              gap: 2,
            }}
          >
            {analysisResult.flags.map((flag, idx) => (
              <Card key={idx}>
                <CardContent>
                  <Box sx={{ display: 'flex', gap: 1, mb: 1 }}>
                    <Chip
                      label={flag.severity.toUpperCase()}
                      size="small"
                      sx={{
                        bgcolor:
                          flag.severity === 'high'
                            ? '#e23b4a'
                            : flag.severity === 'medium'
                              ? '#ec7e00'
                              : '#8d969e',
                        color: '#fff',
                      }}
                    />
                  </Box>
                  <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
                    Account ID: {flag.account_id}
                  </Typography>
                  <Typography variant="body1" sx={{ mb: 1 }}>
                    {flag.reason}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Transactions: {flag.transaction_ids.join(', ')}
                  </Typography>
                </CardContent>
              </Card>
            ))}
          </Box>
        </Box>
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
                onClick={() => setDetailAccount(acc.account)}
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
      {detailAccount && (
        <AccountDetailDialog account={detailAccount} onClose={() => setDetailAccount(null)} />
      )}
    </Box>
  )
}
