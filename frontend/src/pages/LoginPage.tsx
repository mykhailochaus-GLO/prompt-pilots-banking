/**
 * Sign-in screen (shared infrastructure — coordinate changes).
 *
 * One login for everybody: username + password, validated by
 * POST /api/auth/login, which returns the JWT pair the rest of the app
 * authenticates with. The role (customer vs Bank Operations) comes from the
 * user record in the database — nobody picks it on the client.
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

function LoginForm() {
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
      const resp = await login({ username: username.trim(), password })
      const tokens = {
        access_token: resp.data.access_token,
        refresh_token: resp.data.refresh_token,
      }
      if (resp.data.role === 'customer' && resp.data.account) {
        signIn(
          {
            role: 'customer',
            accountId: resp.data.account.id,
            ownerName: resp.data.account.owner_name,
          },
          tokens,
        )
      } else {
        signIn({ role: 'ops' }, tokens)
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
        label="Username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        fullWidth
        required
        autoFocus
        margin="dense"
        sx={darkFieldSx}
        slotProps={{
          htmlInput: {
            // Non-standard name + autoComplete keep browsers from
            // pre-filling saved credentials into the demo form.
            name: 'ledgerbank-login-name',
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
            name: 'ledgerbank-login-secret',
            autoComplete: 'new-password',
          },
        }}
      />
      <Button type="submit" variant="contained" disabled={!canSubmit} sx={{ ...whitePillSx, mt: 2 }}>
        {submitting ? 'Signing in…' : 'Sign in'}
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

      <Card sx={{ bgcolor: '#16181a', border: 'none', width: '100%', maxWidth: 440 }}>
        <CardContent sx={{ p: 4 }}>
          <LoginForm />
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.72)', mt: 3 }}>
            Customers sign in with their account owner name. Don't have an
            account yet? Visit a Bank Operations specialist to open one.
          </Typography>
        </CardContent>
      </Card>
    </Box>
  )
}

const whitePillSx = {
  bgcolor: '#fff',
  color: '#000',
  '&:hover': { bgcolor: '#c9c9cd' },
  // Disabled state must stay readable on the dark card.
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
  // (no white/yellow background, text stays white on the dark card).
  '& input:-webkit-autofill': {
    transition: 'background-color 600000s 0s, color 600000s 0s',
    WebkitTextFillColor: '#fff',
    caretColor: '#fff',
  },
}
