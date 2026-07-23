"""Point all tests at a fresh throwaway SQLite database.

This runs before any test module imports `app.*`, so app.database picks up
the DATABASE_URL override and the dev database (backend/bank.db) is never
touched by tests.
"""

import os
import tempfile

_fd, _path = tempfile.mkstemp(prefix="bank_test_", suffix=".db")
os.close(_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_path}"
