"""Password hashing helpers (shared infrastructure).

Demo-grade salted SHA-256 — good enough for a capstone, no extra
dependencies. Stored format: "<salt>$<hexdigest>".
"""

import hashlib
import secrets


def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.sha256((salt + password).encode()).hexdigest()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, digest = stored.split("$", 1)
    except ValueError:
        return False
    candidate = hashlib.sha256((salt + password).encode()).hexdigest()
    return secrets.compare_digest(candidate, digest)
