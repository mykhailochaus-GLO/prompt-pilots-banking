"""Seed the database with demo data so every use case can be demoed
even before UC1/UC2 are implemented.

Creates 3 customer accounts (plus their logins) and 15 transactions: opening
deposits, a withdrawal, four transfers between the demo accounts (both legs,
so every account has incoming and outgoing money), and a suspicious
withdrawal burst for UC4. Balances are computed from the ledger.

Run:  cd backend && uv run python -m app.seed
Idempotent: skips seeding if any account already exists — delete
backend/bank.db first if you want to re-seed from scratch.
"""

from datetime import datetime, timedelta

from app.bootstrap import ensure_users
from app.database import Base, SessionLocal, engine
from app.models import Account, Transaction, TransactionType, User, UserRole, utcnow
from app.security import hash_password

# Demo sign-in passwords (documented in README.md):
#   Alice Johnson / alice123, Bob Smith / bob123, Carol Diaz / carol123
#   Bank Operations: ops / ops123 (override via backend/.env)

# How each transaction type moves the balance of the account it belongs to.
SIGN = {
    TransactionType.deposit: 1,
    TransactionType.transfer_in: 1,
    TransactionType.withdrawal: -1,
    TransactionType.transfer_out: -1,
}


def _transfer(
    source: Account, dest: Account, amount: int, when: datetime
) -> list[Transaction]:
    """Both legs of a transfer between two accounts.

    Mirrors what UC2's /api/transfers writes: a `transfer_out` on the source
    and a matching `transfer_in` on the destination, each pointing at the
    other account via counterparty_account_id.
    """
    return [
        Transaction(
            account_id=source.id,
            type=TransactionType.transfer_out,
            amount=amount,
            counterparty_account_id=dest.id,
            created_at=when,
        ),
        Transaction(
            account_id=dest.id,
            type=TransactionType.transfer_in,
            amount=amount,
            counterparty_account_id=source.id,
            created_at=when,
        ),
    ]


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(Account).first() is not None:
            print("Database already has accounts — skipping seed.")
            # Still make sure the ops user and any missing customer logins exist.
            ensure_users(engine)
            return

        # Balances start at 0 and are derived from the ledger below, so the
        # two can never drift apart.
        alice = Account(owner_name="Alice Johnson", allowed_limit=0)
        bob = Account(owner_name="Bob Smith", allowed_limit=-50_000)
        carol = Account(owner_name="Carol Diaz", allowed_limit=0)
        db.add_all([alice, bob, carol])
        db.flush()

        # Sign-in credentials for both user types live in the users table.
        db.add_all([
            User(username=alice.owner_name, password_hash=hash_password("alice123"),
                 role=UserRole.customer, account_id=alice.id),
            User(username=bob.owner_name, password_hash=hash_password("bob123"),
                 role=UserRole.customer, account_id=bob.id),
            User(username=carol.owner_name, password_hash=hash_password("carol123"),
                 role=UserRole.customer, account_id=carol.id),
        ])

        now = utcnow()
        txs = [
            # Opening deposits.
            Transaction(account_id=carol.id, type=TransactionType.deposit,
                        amount=1_500_000, created_at=now - timedelta(days=6)),
            Transaction(account_id=alice.id, type=TransactionType.deposit,
                        amount=300_000, created_at=now - timedelta(days=5)),
            Transaction(account_id=bob.id, type=TransactionType.deposit,
                        amount=100_000, created_at=now - timedelta(days=4)),
            # Money moving between the demo accounts — every account ends up
            # with both an incoming and an outgoing transfer in its history.
            *_transfer(alice, bob, 25_000, now - timedelta(days=3)),
            Transaction(account_id=alice.id, type=TransactionType.withdrawal,
                        amount=50_000, created_at=now - timedelta(days=2)),
            *_transfer(bob, carol, 52_000, now - timedelta(days=1)),
            *_transfer(carol, alice, 75_000, now - timedelta(hours=20)),
            *_transfer(bob, alice, 30_000, now - timedelta(hours=8)),
            # A suspicious-looking burst for UC4 to find.
            Transaction(account_id=carol.id, type=TransactionType.withdrawal,
                        amount=400_000, created_at=now - timedelta(hours=3)),
            Transaction(account_id=carol.id, type=TransactionType.withdrawal,
                        amount=400_000, created_at=now - timedelta(hours=2)),
            Transaction(account_id=carol.id, type=TransactionType.withdrawal,
                        amount=399_000, created_at=now - timedelta(hours=1)),
        ]
        db.add_all(txs)

        # Each balance is the sum of its own ledger (integer cents).
        for account in (alice, bob, carol):
            account.balance = sum(
                SIGN[tx.type] * tx.amount for tx in txs if tx.account_id == account.id
            )

        db.commit()
        print(f"Seeded {db.query(Account).count()} accounts "
              f"and {db.query(Transaction).count()} transactions.")
        for account in (alice, bob, carol):
            print(f"  {account.owner_name}: {account.balance / 100:,.2f}")
    finally:
        db.close()

    # Creates the Bank Operations user (ops / ops123 unless overridden).
    ensure_users(engine)


if __name__ == "__main__":
    seed()
