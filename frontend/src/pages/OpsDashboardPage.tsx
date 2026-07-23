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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { analyze, formatCents, getOpsOverview } from '../api/client'
import type { AnalyzeResponse, OpsOverview } from '../api/client'

export default function OpsDashboardPage() {
  const [overview, setOverview] = useState<OpsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysisResult, setAnalysisResult] = useState<AnalyzeResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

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

  const handleAnalyze = async () => {
    setAnalyzing(true)
    setError(null)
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

  const flaggedAccounts = new Set(analysisResult?.flags.map(f => f.account_id) ?? [])
  const flagSeverityMap = new Map(
    analysisResult?.flags.map(f => [f.account_id, f]) ?? []
  )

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
        <Card sx={{ bgcolor: '#f4f4f4' }}>
          <CardContent>
            <Typography color="textSecondary" gutterBottom>
              Flags Found
            </Typography>
            <Typography variant="h4">{analysisResult?.flags.length ?? 0}</Typography>
          </CardContent>
        </Card>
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
      <TableContainer component={Card}>
        <Table>
          <TableHead>
            <TableRow sx={{ bgcolor: '#f4f4f4' }}>
              <TableCell sx={{ fontWeight: 600 }}>Account</TableCell>
              <TableCell align="right" sx={{ fontWeight: 600 }}>
                Balance
              </TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Recent Activity</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {overview?.accounts.map(acc => (
              <TableRow
                key={acc.account.id}
                sx={{
                  borderLeft:
                    flaggedAccounts.has(acc.account.id) && flagSeverityMap.has(acc.account.id)
                      ? `4px solid ${
                          flagSeverityMap.get(acc.account.id)?.severity === 'high'
                            ? '#e23b4a'
                            : flagSeverityMap.get(acc.account.id)?.severity === 'medium'
                              ? '#ec7e00'
                              : '#8d969e'
                        }`
                      : 'none',
                }}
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
    </Box>
  )
}
