"""Claude API client for suspicious-activity analysis (UC4).

Scaffolding ships this as a stub. The UC4 student implements
`analyze_transactions` following docs/plans/UC4-ops-dashboard.md.

Setup:
  - `uv sync` already installs the `anthropic` SDK.
  - Copy backend/.env.example to backend/.env and set ANTHROPIC_API_KEY.

Implementation guidance:
  - Use the official Anthropic SDK (`anthropic.Anthropic()`), model
    "claude-opus-4-8".
  - Use structured outputs so the response always parses: pass
    output_config={"format": {"type": "json_schema", "schema": ...}} matching
    app.schemas.AnalyzeResponse, then json.loads the first text block.
  - Keep the prompt small: send a compact JSON list of transactions
    (id, account_id, type, amount, created_at), not ORM objects.
"""

import os

from dotenv import load_dotenv

from app.schemas import AnalyzeResponse

load_dotenv()

MODEL = "claude-opus-4-8"


def is_configured() -> bool:
    """True when an API key is available."""
    return bool(os.environ.get("ANTHROPIC_API_KEY"))


def analyze_transactions(transactions: list[dict]) -> AnalyzeResponse:
    """Send recent transactions to Claude and return structured
    suspicious-activity flags.

    Args:
        transactions: compact dicts, e.g.
            {"id": 1, "account_id": 2, "type": "withdrawal",
             "amount": 500000, "created_at": "2026-07-23T10:00:00Z"}

    Returns:
        AnalyzeResponse with zero or more flags and a one-paragraph summary.
    """
    raise NotImplementedError("Owned by UC4 — see docs/plans/UC4-ops-dashboard.md")
