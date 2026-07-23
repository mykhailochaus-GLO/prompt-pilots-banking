/**
 * UC1 — Open an account and see the current balance.
 * Implemented per docs/plans/UC1-open-account-balance.md.
 *
 * Role-aware (src/auth.tsx):
 *  - customer: sees ONLY their own account balance ("My Account")
 *  - ops: sees all accounts and can open new ones
 */
import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material'
import {
  createAccount,
  getAccount,
  listAccounts,
  formatCents,
  type Account,
} from '../api/client'
import { useAuth } from '../auth'
import AccountDetailDialog from '../components/AccountDetailDialog'

function AccountCard({
  account,
  big = false,
  onClick,
}: {
  account: Account
  big?: boolean
  onClick?: () => void
}) {
  return (
    <Card
      onClick={onClick}
      sx={onClick ? { cursor: 'pointer', '&:hover': { bgcolor: '#f4f4f4' } } : undefined}
    >
      <CardContent sx={{ p: 4 }}>
        <Typography variant="h5" gutterBottom>
          {account.owner_name}
        </Typography>
        <Typography variant={big ? 'h1' : 'h3'} sx={{ my: 1 }}>
          {formatCents(account.balance)}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          Account #{account.id} · opened {new Date(account.created_at).toLocaleDateString()}
        </Typography>
        {account.allowed_limit < 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            Overdraft up to {formatCents(-account.allowed_limit)}
          </Typography>
        )}
      </CardContent>
    </Card>
  )
}

/** Customer view: only the signed-in user's account. */
function MyAccountView({ accountId }: { accountId: number }) {
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    getAccount(accountId)
      .then((resp) => setAccount(resp.data))
      .catch((err) =>
        setError(err.response?.data?.detail ?? 'Failed to load your account'),
      )
      .finally(() => setLoading(false))
  }, [accountId])

  useEffect(() => {
    refresh()
  }, [refresh])

  return (
    <Box sx={{ maxWidth: 560, mx: 'auto' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 4, gap: 2 }}>
        <Typography variant="h2" sx={{ flexGrow: 1 }}>
          My Account
        </Typography>
        <Button variant="text" onClick={refresh}>
          Refresh
        </Button>
      </Box>
      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}>
          <CircularProgress />
        </Box>
      ) : (
        account && <AccountCard account={account} big onClick={() => setDetailOpen(true)} />
      )}
      {!loading && account && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'center' }}>
          Click the card to see your history and dashboard.
        </Typography>
      )}
      {detailOpen && account && (
        <AccountDetailDialog account={account} onClose={() => setDetailOpen(false)} />
      )}
    </Box>
  )
}

/** Ops view: all accounts + open-account dialog. */
function AllAccountsView() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [detailAccount, setDetailAccount] = useState<Account | null>(null)
  const [ownerName, setOwnerName] = useState('')
  const [password, setPassword] = useState('')
  const [depositDollars, setDepositDollars] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    listAccounts()
      .then((resp) => setAccounts(resp.data))
      .catch((err) =>
        setError(err.response?.data?.detail ?? 'Failed to load accounts'),
      )
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const closeDialog = () => {
    setDialogOpen(false)
    setFormError(null)
  }

  const handleCreate = async () => {
    const name = ownerName.trim()
    if (!name) {
      setFormError('Owner name is required')
      return
    }
    if (password.length < 4) {
      setFormError('Password must be at least 4 characters')
      return
    }
    const dollars = depositDollars.trim() === '' ? 0 : parseFloat(depositDollars)
    if (Number.isNaN(dollars) || dollars < 0) {
      setFormError('Initial deposit must be a non-negative amount')
      return
    }
    setSubmitting(true)
    setFormError(null)
    try {
      await createAccount({
        owner_name: name,
        password,
        initial_deposit: Math.round(dollars * 100),
      })
      setOwnerName('')
      setPassword('')
      setDepositDollars('')
      closeDialog()
      refresh()
    } catch (err: any) {
      setFormError(err.response?.data?.detail ?? 'Failed to open account')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 4, gap: 2 }}>
        <Typography variant="h2" sx={{ flexGrow: 1 }}>
          Accounts
        </Typography>
        <Button variant="text" onClick={refresh}>
          Refresh
        </Button>
        <Button variant="contained" onClick={() => setDialogOpen(true)}>
          Open account
        </Button>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}>
          <CircularProgress />
        </Box>
      ) : accounts.length === 0 && !error ? (
        <Card sx={{ backgroundColor: '#f4f4f4', border: 'none' }}>
          <CardContent sx={{ p: 6, textAlign: 'center' }}>
            <Typography variant="h4" gutterBottom>
              No accounts yet
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
              Open the first one to get started.
            </Typography>
            <Button variant="contained" onClick={() => setDialogOpen(true)}>
              Open account
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gap: 3,
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, 1fr)',
              md: 'repeat(3, 1fr)',
            },
          }}
        >
          {accounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              onClick={() => setDetailAccount(account)}
            />
          ))}
        </Box>
      )}

      {detailAccount && (
        <AccountDetailDialog account={detailAccount} onClose={() => setDetailAccount(null)} />
      )}

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="xs">
        <DialogTitle>
          <Typography variant="h4" component="span">
            Open a new account
          </Typography>
        </DialogTitle>
        <DialogContent>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {formError}
            </Alert>
          )}
          <TextField
            label="Owner name"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            fullWidth
            required
            autoFocus
            margin="normal"
          />
          <TextField
            label="Customer password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            helperText="The customer will sign in with their owner name and this password"
            fullWidth
            required
            margin="normal"
          />
          <TextField
            label="Initial deposit ($)"
            value={depositDollars}
            onChange={(e) => setDepositDollars(e.target.value)}
            fullWidth
            margin="normal"
            placeholder="0.00"
            slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button variant="text" onClick={closeDialog} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleCreate} disabled={submitting}>
            {submitting ? 'Opening…' : 'Open account'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default function AccountsPage() {
  const { user } = useAuth()
  if (user?.role === 'customer') {
    return <MyAccountView accountId={user.accountId} />
  }
  return <AllAccountsView />
}
