/**
 * App shell: dark nav bar (two-mode canvas per docs/DESIGN.md) with
 * role-based navigation. Shared infrastructure — do not restructure without
 * coordinating; adding your own route/nav entry is fine.
 *
 * Roles (see src/auth.tsx):
 *  - customer: My Account / Move Money / History, scoped to their account
 *  - ops:      everything, including the Ops Dashboard
 */
import { useEffect, useState } from 'react'
import { AppBar, Box, Button, Chip, Container, Toolbar, Typography } from '@mui/material'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { getHealth } from './api/client'
import { useAuth } from './auth'
import LoginPage from './pages/LoginPage'
import AccountsPage from './pages/AccountsPage'
import MoneyMovementPage from './pages/MoneyMovementPage'
import HistoryPage from './pages/HistoryPage'
import OpsDashboardPage from './pages/OpsDashboardPage'

const CUSTOMER_NAV = [
  { to: '/', label: 'My Account' },
  { to: '/move-money', label: 'Move Money' },
  { to: '/history', label: 'History' },
]

const OPS_NAV = [
  { to: '/', label: 'Accounts' },
  { to: '/move-money', label: 'Move Money' },
  { to: '/history', label: 'History' },
  { to: '/ops', label: 'Ops Dashboard' },
]

export default function App() {
  const location = useLocation()
  const { user, signOut } = useAuth()
  const [backendUp, setBackendUp] = useState<boolean | null>(null)

  useEffect(() => {
    getHealth()
      .then(() => setBackendUp(true))
      .catch(() => setBackendUp(false))
  }, [])

  if (!user) return <LoginPage />

  const nav = user.role === 'ops' ? OPS_NAV : CUSTOMER_NAV

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="sticky">
        <Toolbar sx={{ minHeight: 64, gap: 2 }}>
          <Typography variant="h5" sx={{ color: '#fff', mr: 2 }}>
            Ledger<Box component="span" sx={{ color: 'primary.light' }}>Bank</Box>
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexGrow: 1 }}>
            {nav.map(({ to, label }) => {
              const active = location.pathname === to
              return (
                <Box
                  key={to}
                  component={Link}
                  to={to}
                  sx={{
                    px: 2,
                    py: 1,
                    borderRadius: 9999,
                    textDecoration: 'none',
                    fontSize: 14,
                    fontWeight: 600,
                    color: active ? '#000' : 'rgba(255,255,255,0.72)',
                    bgcolor: active ? '#fff' : 'transparent',
                    '&:hover': { color: active ? '#000' : '#fff' },
                  }}
                >
                  {label}
                </Box>
              )
            })}
          </Box>
          <Chip
            size="small"
            label={user.role === 'ops' ? 'Bank Operations' : user.ownerName}
            sx={{ bgcolor: '#494fdf', color: '#fff', fontWeight: 600 }}
          />
          <Chip
            size="small"
            label={backendUp === null ? 'checking…' : backendUp ? 'API online' : 'API offline'}
            sx={{
              bgcolor: '#16181a',
              color: backendUp ? '#00a87e' : '#e23b4a',
              fontWeight: 600,
            }}
          />
          <Button
            size="small"
            onClick={signOut}
            sx={{ color: 'rgba(255,255,255,0.72)', minHeight: 0, px: 2 }}
          >
            Sign out
          </Button>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Routes>
          <Route path="/" element={<AccountsPage />} />
          <Route path="/move-money" element={<MoneyMovementPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route
            path="/ops"
            element={user.role === 'ops' ? <OpsDashboardPage /> : <Navigate to="/" replace />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Container>
    </Box>
  )
}
