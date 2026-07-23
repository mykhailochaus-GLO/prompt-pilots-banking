/**
 * UC2 — Deposit, withdraw, and transfer money.
 * Owned by the UC2 student. Plan: docs/plans/UC2-money-movement.md
 */
import { useEffect, useState } from 'react'
import type { AlertColor } from '@mui/material'
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  MenuItem,
  Select,
  TextField,
  Typography,
} from '@mui/material'
import { deposit, withdraw, transfer, listAccounts, listTransferDestinations, getAccount, formatCents } from '../api/client'
import type { Account } from '../api/client'
import { useAuth } from '../auth'

export default function MoneyMovementPage() {
  // Role scoping: customers act only on their own account; ops sees all
  // accounts. Customers may not call listAccounts (403), so they load just
  // their own account and pick a transfer destination from
  // /accounts/transfer-destinations.
  const { user } = useAuth()
  const isCustomer = user?.role === 'customer'
  const ownAccountId = isCustomer ? user.accountId : ''

  const [accounts, setAccounts] = useState<Account[]>([])
  const [allAccounts, setAllAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingAccounts, setLoadingAccounts] = useState(false)

  // Deposit state
  const [depositAccountId, setDepositAccountId] = useState<number | ''>(ownAccountId)
  const [depositAmount, setDepositAmount] = useState('')
  const [depositPending, setDepositPending] = useState(false)

  // Withdraw state
  const [withdrawAccountId, setWithdrawAccountId] = useState<number | ''>(ownAccountId)
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawPending, setWithdrawPending] = useState(false)

  // Transfer state
  const [transferFromId, setTransferFromId] = useState<number | ''>(ownAccountId)
  const [transferToId, setTransferToId] = useState<number | ''>('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferPending, setTransferPending] = useState(false)

  // Feedback state
  const [alertType, setAlertType] = useState<AlertColor | undefined>()
  const [alertMessage, setAlertMessage] = useState('')
  const [showAlert, setShowAlert] = useState(false)

  // Load accounts on mount
  useEffect(() => {
    loadAccounts()
  }, [])

  const loadAccounts = async () => {
    setLoadingAccounts(true)
    try {
      if (isCustomer) {
        const res = await getAccount(user.accountId)
        setAccounts([res.data])
      } else {
        const res = await listAccounts()
        setAccounts(res.data)
      }
    } catch (err) {
      setAlertType('error')
      setAlertMessage('Failed to load accounts')
      setShowAlert(true)
    } finally {
      setLoadingAccounts(false)
      setLoading(false)
    }
  }

  const showSuccess = (message: string) => {
    setAlertType('success')
    setAlertMessage(message)
    setShowAlert(true)
  }

  const showError = (message: string) => {
    setAlertType('error')
    setAlertMessage(message)
    setShowAlert(true)
  }

  const parseAmount = (value: string): number => Math.round(parseFloat(value) * 100)

  // Validation helpers
  const isValidAmount = (amountStr: string): boolean => {
    if (!amountStr || amountStr.trim() === '') return false
    const num = parseFloat(amountStr)
    return !isNaN(num) && num > 0
  }

  const getAmountError = (amountStr: string): string | null => {
    if (!amountStr || amountStr.trim() === '') return null
    const num = parseFloat(amountStr)
    if (isNaN(num)) return 'Amount must be a valid number'
    if (num <= 0) return 'Amount must be positive'
    if (num > 999999999) return 'Amount is too large'
    return null
  }

  const getTransferError = (): string | null => {
    const fromId = user?.role === 'customer' ? user.accountId : transferFromId
    if (!fromId || !transferToId) return null
    if (fromId === transferToId) return 'Cannot transfer to the same account'
    return null
  }

  // Set default account IDs for customers
  useEffect(() => {
    if (user?.role === 'customer' && accounts.length > 0) {
      setDepositAccountId(user.accountId)
      setWithdrawAccountId(user.accountId)
      setTransferFromId(user.accountId)
    }
  }, [user, accounts])

  const handleDeposit = async () => {
    const targetAccountId = user?.role === 'customer' ? user.accountId : depositAccountId

    if (!targetAccountId) {
      showError('Select an account')
      return
    }

    const amountError = getAmountError(depositAmount)
    if (amountError) {
      showError(amountError)
      return
    }

    setDepositPending(true)
    try {
      const cents = parseAmount(depositAmount)
      const res = await deposit(targetAccountId as number, cents)
      showSuccess(`Deposited ${formatCents(cents)} to ${res.data.owner_name}. New balance: ${formatCents(res.data.balance)}`)
      setDepositAmount('')
      await loadAccounts()
    } catch (err: any) {
      showError(err.response?.data?.detail || 'Deposit failed')
    } finally {
      setDepositPending(false)
    }
  }

  const handleWithdraw = async () => {
    const targetAccountId = user?.role === 'customer' ? user.accountId : withdrawAccountId

    if (!targetAccountId) {
      showError('Select an account')
      return
    }

    const amountError = getAmountError(withdrawAmount)
    if (amountError) {
      showError(amountError)
      return
    }

    setWithdrawPending(true)
    try {
      const cents = parseAmount(withdrawAmount)
      const res = await withdraw(targetAccountId as number, cents)
      showSuccess(`Withdrew ${formatCents(cents)} from ${res.data.owner_name}. New balance: ${formatCents(res.data.balance)}`)
      setWithdrawAmount('')
      await loadAccounts()
    } catch (err: any) {
      showError(err.response?.data?.detail || 'Withdrawal failed')
    } finally {
      setWithdrawPending(false)
    }
  }

  const handleTransfer = async () => {
    const fromId = user?.role === 'customer' ? user.accountId : transferFromId

    if (!fromId) {
      showError('Select a source account')
      return
    }

    if (!transferToId) {
      showError('Select a destination account')
      return
    }

    if (fromId === transferToId) {
      showError('Cannot transfer to the same account')
      return
    }

    const amountError = getAmountError(transferAmount)
    if (amountError) {
      showError(amountError)
      return
    }

    setTransferPending(true)
    try {
      const cents = parseAmount(transferAmount)
      const res = await transfer({
        from_account_id: fromId as number,
        to_account_id: transferToId as number,
        amount: cents,
      })
      const fromName = res.data.from_account.owner_name
      const toName = res.data.to_account.owner_name
      showSuccess(
        `Transferred ${formatCents(cents)} from ${fromName} to ${toName}. New balances: ${fromName} ${formatCents(res.data.from_account.balance)}, ${toName} ${formatCents(res.data.to_account.balance)}`
      )
      setTransferAmount('')
      await loadAccounts()
    } catch (err: any) {
      showError(err.response?.data?.detail || 'Transfer failed')
    } finally {
      setTransferPending(false)
    }
  }

  // Load accounts for transfer "To" dropdown
  useEffect(() => {
    const fetchAllAccounts = async () => {
      try {
        const res = await listTransferDestinations()
        setAllAccounts(res.data)
      } catch (err) {
        // Silently fail — transfer dropdown won't work but UI won't crash
      }
    }
    fetchAllAccounts()
  }, [])

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    )
  }

  const accountOptions = accounts.map((acc) => (
    <MenuItem key={acc.id} value={acc.id}>
      {acc.owner_name} — {formatCents(acc.balance)}
    </MenuItem>
  ))

  const transferToOptions = (user?.role === 'customer' ? allAccounts : accounts).map((acc) => (
    <MenuItem key={acc.id} value={acc.id}>
      {acc.owner_name} — {formatCents(acc.balance)}
    </MenuItem>
  ))

  const customerAccount = user?.role === 'customer' ? accounts[0] : null

  return (
    <Box>
      <Typography variant="h2" sx={{ mb: 1 }}>
        Move Money
      </Typography>
      <Typography variant="body1" sx={{ mb: 4, color: 'text.secondary' }}>
        Deposit, withdraw, or transfer money between accounts. All operations are processed immediately and safely.
      </Typography>

      {/* Alert zone */}
      {showAlert && (
        <Alert
          severity={alertType}
          onClose={() => setShowAlert(false)}
          sx={{ mb: 3 }}
        >
          {alertMessage}
        </Alert>
      )}

      {/* Empty state */}
      {accounts.length === 0 && (
        <Alert severity="info" sx={{ mb: 4 }}>
          No accounts yet. Create an account first to start moving money.
        </Alert>
      )}

      {/* Three cards grid */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' }, gap: 2, mb: 4 }}>
        {/* Deposit Card */}
        <div>
          <Card sx={{ p: 3, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
              <Typography sx={{ fontSize: 24, color: 'primary.main' }}>↓</Typography>
              <Typography variant="h5">Deposit</Typography>
            </Box>

            {user?.role === 'customer' ? (
              <Box sx={{ mb: 2, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>Account</Typography>
                <Typography variant="body1" sx={{ fontWeight: 500 }}>
                  {customerAccount?.owner_name}
                </Typography>
              </Box>
            ) : (
              <Select
                fullWidth
                value={depositAccountId}
                onChange={(e) => setDepositAccountId(e.target.value as number)}
                displayEmpty
                sx={{ mb: 2 }}
              >
                <MenuItem value="">Select account</MenuItem>
                {accountOptions}
              </Select>
            )}

            <TextField
              fullWidth
              label="Amount ($)"
              type="number"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              disabled={depositPending || loadingAccounts}
              error={!!getAmountError(depositAmount)}
              helperText={getAmountError(depositAmount)}
              sx={{ mb: 2 }}
            />

            <Button
              fullWidth
              variant="contained"
              onClick={handleDeposit}
              disabled={depositPending || !isValidAmount(depositAmount) || loadingAccounts}
              sx={{ height: 48 }}
            >
              {depositPending ? <CircularProgress size={24} /> : 'Deposit'}
            </Button>
          </Card>
        </div>

        {/* Withdraw Card */}
        <div>
          <Card sx={{ p: 3, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
              <Typography sx={{ fontSize: 24, color: 'primary.main' }}>↑</Typography>
              <Typography variant="h5">Withdraw</Typography>
            </Box>

            {user?.role === 'customer' ? (
              <Box sx={{ mb: 2, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>Account</Typography>
                <Typography variant="body1" sx={{ fontWeight: 500 }}>
                  {customerAccount?.owner_name}
                </Typography>
              </Box>
            ) : (
              <Select
                fullWidth
                value={withdrawAccountId}
                onChange={(e) => setWithdrawAccountId(e.target.value as number)}
                displayEmpty
                sx={{ mb: 2 }}
              >
                <MenuItem value="">Select account</MenuItem>
                {accountOptions}
              </Select>
            )}

            <TextField
              fullWidth
              label="Amount ($)"
              type="number"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              disabled={withdrawPending || loadingAccounts}
              error={!!getAmountError(withdrawAmount)}
              helperText={getAmountError(withdrawAmount)}
              sx={{ mb: 2 }}
            />

            <Button
              fullWidth
              variant="contained"
              onClick={handleWithdraw}
              disabled={withdrawPending || !isValidAmount(withdrawAmount) || loadingAccounts}
              sx={{ height: 48 }}
            >
              {withdrawPending ? <CircularProgress size={24} /> : 'Withdraw'}
            </Button>
          </Card>
        </div>

        {/* Transfer Card */}
        <div>
          <Card sx={{ p: 3, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
              <Typography sx={{ fontSize: 24, color: 'primary.main' }}>↔</Typography>
              <Typography variant="h5">Transfer</Typography>
            </Box>

            {user?.role === 'customer' ? (
              <Box sx={{ mb: 2, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>From</Typography>
                <Typography variant="body1" sx={{ fontWeight: 500 }}>
                  {customerAccount?.owner_name}
                </Typography>
              </Box>
            ) : (
              <Select
                fullWidth
                value={transferFromId}
                onChange={(e) => setTransferFromId(e.target.value as number)}
                displayEmpty
                sx={{ mb: 2 }}
              >
                <MenuItem value="">From account</MenuItem>
                {accountOptions}
              </Select>
            )}

            <Select
              fullWidth
              value={transferToId}
              onChange={(e) => setTransferToId(e.target.value as number)}
              displayEmpty
              sx={{ mb: 2 }}
            >
              <MenuItem value="">To account</MenuItem>
              {transferToOptions}
            </Select>

            {getTransferError() && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {getTransferError()}
              </Alert>
            )}

            <TextField
              fullWidth
              label="Amount ($)"
              type="number"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              disabled={transferPending || loadingAccounts}
              error={!!getAmountError(transferAmount)}
              helperText={getAmountError(transferAmount)}
              sx={{ mb: 2 }}
            />

            <Button
              fullWidth
              variant="contained"
              onClick={handleTransfer}
              disabled={transferPending || !transferToId || !isValidAmount(transferAmount) || !!getTransferError() || loadingAccounts}
              sx={{ height: 48 }}
            >
              {transferPending ? <CircularProgress size={24} /> : 'Transfer'}
            </Button>
          </Card>
        </div>
      </Box>

      {/* Refresh button */}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button
          variant="text"
          onClick={() => loadAccounts()}
          disabled={loadingAccounts}
        >
          Refresh balances
        </Button>
      </Box>
    </Box>
  )
}
