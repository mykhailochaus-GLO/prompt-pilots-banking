/**
 * Shared account drill-down dialog: full transaction history (with running
 * balance), stat tiles, and a balance-over-time chart for one account.
 *
 * Role-aware data source:
 *  - ops: GET /api/ops/accounts/{id}/history (full history)
 *  - customer: GET /api/accounts/{id}/transactions (own account only,
 *    newest 200 — enough for the demo dataset)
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCents, getOpsAccountHistory, listTransactions } from '../api/client'
import type { Account, Transaction } from '../api/client'
import { useAuth } from '../auth'

const isCredit = (tx: Transaction) => tx.type === 'deposit' || tx.type === 'transfer_in'

export default function AccountDetailDialog({
  account,
  onClose,
}: {
  account: Account
  onClose: () => void
}) {
  const { user } = useAuth()
  const [transactions, setTransactions] = useState<Transaction[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const fetchTxs =
      user?.role === 'ops'
        ? getOpsAccountHistory(account.id).then((res) => res.data.transactions)
        : listTransactions(account.id, 200).then((res) => res.data.items)
    fetchTxs
      .then((txs) => {
        if (cancelled) return
        // Normalize to oldest-first regardless of endpoint ordering.
        setTransactions(
          [...txs].sort(
            (a, b) =>
              new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id,
          ),
        )
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.response?.data?.detail ?? 'Failed to fetch account history')
      })
    return () => {
      cancelled = true
    }
  }, [account.id, user?.role])

  // Walk oldest-first, tracking the running balance after each transaction
  // (starting balance = current balance minus the net of the fetched window).
  const rows = (() => {
    if (!transactions) return []
    const netChange = transactions.reduce(
      (sum, tx) => sum + (isCredit(tx) ? tx.amount : -tx.amount),
      0,
    )
    let running = account.balance - netChange
    return transactions.map((tx) => {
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
            {account.owner_name}
          </Typography>
          <Typography variant="caption" color="textSecondary" sx={{ ml: 1 }}>
            ID: {account.id}
          </Typography>
        </Box>
        <Button onClick={onClose}>Close</Button>
      </DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {!transactions && !error && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress />
          </Box>
        )}
        {transactions && (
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
                  <Typography variant="h6">{formatCents(account.balance)}</Typography>
                </CardContent>
              </Card>
              <Card sx={{ bgcolor: '#f4f4f4' }}>
                <CardContent>
                  <Typography variant="caption" color="textSecondary">
                    Transactions
                  </Typography>
                  <Typography variant="h6">{transactions.length}</Typography>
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
                          {tx.counterparty_name ??
                            (tx.counterparty_account_id != null
                              ? `Account ${tx.counterparty_account_id}`
                              : '—')}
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
