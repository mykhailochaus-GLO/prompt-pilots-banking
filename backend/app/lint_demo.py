"""Deliberately bad file to prove the Code Quality workflow catches violations.

This file exists only on the test/19-lint-check branch and must never be merged.
"""

import os
import json
import sys
from datetime import datetime, timezone


def get_time():
    unused = "never read"
    return datetime.now(timezone.utc)
