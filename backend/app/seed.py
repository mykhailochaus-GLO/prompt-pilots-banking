"""Seed the database with demo data so every use case can be demoed
even before UC1/UC2 are implemented.

Run:  cd backend && uv run python -m app.seed
Idempotent: skips seeding if any account already exists.
"""

from datetime import timedelta

from app.database import Base, SessionLocal, engine
from app.models import Account, Transaction, TransactionType, utcnow
from app.security import hash_password

# Demo sign-in passwords (documented in README.md):
#   Alice Johnson / alice123, Bob Smith / bob123, Carol Diaz / carol123
#   Bank Operations: ops / ops123 (override via backend/.env)


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(Account).first() is not None:
            print("Database already has accounts — skipping seed.")
            return

        alice = Account(owner_name="Alice Johnson", password_hash=hash_password("alice123"),
                        balance=250_000, allowed_limit=0)
        bob = Account(owner_name="Bob Smith", password_hash=hash_password("bob123"),
                      balance=48_000, allowed_limit=-50_000)
        carol = Account(owner_name="Carol Diaz", password_hash=hash_password("carol123"),
                        balance=1_200_000, allowed_limit=0)
        db.add_all([alice, bob, carol])
        db.flush()

        now = utcnow()
        txs = [
            Transaction(account_id=alice.id, type=TransactionType.deposit,
                        amount=300_000, created_at=now - timedelta(days=5)),
            Transaction(account_id=alice.id, type=TransactionType.withdrawal,
                        amount=50_000, created_at=now - timedelta(days=2)),
            Transaction(account_id=bob.id, type=TransactionType.deposit,
                        amount=100_000, created_at=now - timedelta(days=4)),
            Transaction(account_id=bob.id, type=TransactionType.transfer_out,
                        amount=52_000, counterparty_account_id=carol.id,
                        created_at=now - timedelta(days=1)),
            Transaction(account_id=carol.id, type=TransactionType.transfer_in,
                        amount=52_000, counterparty_account_id=bob.id,
                        created_at=now - timedelta(days=1)),
            # A suspicious-looking burst for UC4 to find.
            Transaction(account_id=carol.id, type=TransactionType.withdrawal,
                        amount=400_000, created_at=now - timedelta(hours=3)),
            Transaction(account_id=carol.id, type=TransactionType.withdrawal,
                        amount=400_000, created_at=now - timedelta(hours=2)),
            Transaction(account_id=carol.id, type=TransactionType.withdrawal,
                        amount=399_000, created_at=now - timedelta(hours=1)),
        ]
        db.add_all(txs)
        db.commit()
        print(f"Seeded {db.query(Account).count()} accounts "
              f"and {db.query(Transaction).count()} transactions.")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
