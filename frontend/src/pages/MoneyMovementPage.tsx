/**
 * UC2 — Deposit, withdraw, and transfer money.
 * Owned by the UC2 student. Plan: docs/plans/UC2-money-movement.md
 */
import PagePlaceholder from './PagePlaceholder'

export default function MoneyMovementPage() {
  return (
    <PagePlaceholder
      title="Move Money"
      owner="UC2"
      planFile="docs/plans/UC2-money-movement.md"
      description="Deposit into, withdraw from, and transfer between accounts. Withdrawals and transfers must never take an account below its allowed limit — even under concurrent requests."
    />
  )
}
