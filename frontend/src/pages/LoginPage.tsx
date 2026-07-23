/**
 * Sign-in screen (shared infrastructure — coordinate changes).
 *
 * Two separate logins, both validated by POST /api/auth/login:
 *  - Customer: account owner name + password
 *  - Bank Operations: ops username + password (backend/.env, default ops/ops123)
 *
 * No account list, no balances, no self-service account creation — accounts
 * are opened by Bank Operations inside the app.
 * Styled after the dark "storytelling canvas" from docs/DESIGN.md.
 */
import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  TextField,
  Typography,
} from '@mui/material'
import { login } from '../api/client'
import { useAuth } from '../auth'

function LoginForm({
  role,
  usernameLabel,
  submitLabel,
}: {
  role: 'customer' | 'ops'
  usernameLabel: string
  submitLabel: string
}) {
  const { signIn } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const canSubmit = username.trim() !== '' && password !== '' && !submitting

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      const resp = await login({ role, username: username.trim(), password })
      if (resp.data.role === 'customer' && resp.data.account) {
        signIn({
          role: 'customer',
          accountId: resp.data.account.id,
          ownerName: resp.data.account.owner_name,
        })
      } else {
        signIn({ role: 'ops' })
      }
    } catch (err: any) {
      setError(err.response?.data?.detail ?? 'Sign-in failed — is the backend running?')
      setSubmitting(false)
    }
  }

  return (
    <Box component="form" onSubmit={handleSubmit} autoComplete="off">
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <TextField
        label={usernameLabel}
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        fullWidth
        required
        margin="dense"
        sx={darkFieldSx}
        slotProps={{
          htmlInput: {
            // Non-standard name + autoComplete keep browsers from
            // pre-filling saved credentials into the demo forms.
            name: `${role}-login-name`,
            autoComplete: 'off',
          },
        }}
      />
      <TextField
        label="Password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        fullWidth
        required
        margin="dense"
        sx={darkFieldSx}
        slotProps={{
          htmlInput: {
            name: `${role}-login-secret`,
            autoComplete: 'new-password',
          },
        }}
      />
      <Button type="submit" variant="contained" disabled={!canSubmit} sx={{ ...whitePillSx, mt: 2 }}>
        {submitting ? 'Signing in…' : submitLabel}
      </Button>
    </Box>
  )
}

export default function LoginPage() {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: '#000',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        px: 3,
        py: 8,
      }}
    >
      <Typography variant="h1" sx={{ color: '#fff', mb: 1, textAlign: 'center' }}>
        Ledger<Box component="span" sx={{ color: 'primary.light' }}>Bank</Box>
      </Typography>
      <Typography sx={{ color: 'rgba(255,255,255,0.72)', mb: 6, textAlign: 'center' }}>
        Sign in to continue
      </Typography>

      <Box
        sx={{
          display: 'grid',
          gap: 3,
          width: '100%',
          maxWidth: 880,
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          alignItems: 'stretch',
        }}
      >
        {/* Customer */}
        <Card sx={{ bgcolor: '#16181a', border: 'none' }}>
          <CardContent sx={{ p: 4 }}>
            <Typography variant="h4" sx={{ color: '#fff', mb: 1 }}>
              Customer
            </Typography>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.72)', mb: 3 }}>
              Access your own account. Don't have one yet? Visit a Bank
              Operations specialist to open it.
            </Typography>
            <LoginForm
              role="customer"
              usernameLabel="Account owner name"
              submitLabel="Sign in as customer"
            />
          </CardContent>
        </Card>

        {/* Bank Operations */}
        <Card sx={{ bgcolor: '#494fdf', border: 'none' }}>
          <CardContent sx={{ p: 4 }}>
            <Typography variant="h4" sx={{ color: '#fff', mb: 1 }}>
              Bank Operations
            </Typography>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.85)', mb: 3 }}>
              Full access: open accounts, all balances, money movement, and
              the real-time ops dashboard.
            </Typography>
            <LoginForm
              role="ops"
              usernameLabel="Ops username"
              submitLabel="Sign in as Bank Operations"
            />
          </CardContent>
        </Card>
      </Box>
    </Box>
  )
}

const whitePillSx = {
  bgcolor: '#fff',
  color: '#000',
  '&:hover': { bgcolor: '#c9c9cd' },
  // Disabled state must stay readable on the dark cards.
  '&.Mui-disabled': {
    bgcolor: 'rgba(255,255,255,0.25)',
    color: 'rgba(255,255,255,0.75)',
  },
}

const darkFieldSx = {
  '& .MuiOutlinedInput-root': {
    color: '#fff',
    '& fieldset': { borderColor: 'rgba(255,255,255,0.35)' },
    '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.65)' },
  },
  '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.72)' },
  '& .MuiInputLabel-root.Mui-focused': { color: '#fff' },
  // If the browser autofills anyway, keep the field looking untouched
  // (no white/yellow background, text stays white on the dark cards).
  '& input:-webkit-autofill': {
    transition: 'background-color 600000s 0s, color 600000s 0s',
    WebkitTextFillColor: '#fff',
    caretColor: '#fff',
  },
}
