/**
 * App shell: dark nav bar (two-mode canvas per docs/design-system.md)
 * with routes to the four use-case pages. Shared infrastructure — do not
 * restructure without coordinating; adding your own route/nav entry is fine.
 */
import { useEffect, useState } from 'react'
import { AppBar, Box, Chip, Container, Toolbar, Typography } from '@mui/material'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { getHealth } from './api/client'
import AccountsPage from './pages/AccountsPage'
import MoneyMovementPage from './pages/MoneyMovementPage'
import HistoryPage from './pages/HistoryPage'
import OpsDashboardPage from './pages/OpsDashboardPage'

const NAV = [
  { to: '/', label: 'Accounts' },
  { to: '/move-money', label: 'Move Money' },
  { to: '/history', label: 'History' },
  { to: '/ops', label: 'Ops Dashboard' },
]

export default function App() {
  const location = useLocation()
  const [backendUp, setBackendUp] = useState<boolean | null>(null)

  useEffect(() => {
    getHealth()
      .then(() => setBackendUp(true))
      .catch(() => setBackendUp(false))
  }, [])

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="sticky">
        <Toolbar sx={{ minHeight: 64, gap: 4 }}>
          <Typography variant="h5" sx={{ color: '#fff', mr: 2 }}>
            Ledger<Box component="span" sx={{ color: 'primary.light' }}>Bank</Box>
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexGrow: 1 }}>
            {NAV.map(({ to, label }) => {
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
            label={backendUp === null ? 'checking…' : backendUp ? 'API online' : 'API offline'}
            sx={{
              bgcolor: '#16181a',
              color: backendUp ? '#00a87e' : '#e23b4a',
              fontWeight: 600,
            }}
          />
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Routes>
          <Route path="/" element={<AccountsPage />} />
          <Route path="/move-money" element={<MoneyMovementPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/ops" element={<OpsDashboardPage />} />
        </Routes>
      </Container>
    </Box>
  )
}
