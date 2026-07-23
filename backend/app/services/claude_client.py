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

import json
import os

import anthropic
from dotenv import load_dotenv

from app.schemas import AnalyzeResponse

load_dotenv()

MODEL = "claude-opus-4-8"

ANALYZE_SCHEMA = {
    "type": "object",
    "properties": {
        "flags": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "account_id": {"type": "integer"},
                    "transaction_ids": {"type": "array", "items": {"type": "integer"}},
                    "severity": {"type": "string", "enum": ["low", "medium", "high"]},
                    "reason": {"type": "string"},
                },
                "required": ["account_id", "transaction_ids", "severity", "reason"],
                "additionalProperties": False,
            },
        },
        "summary": {"type": "string"},
    },
    "required": ["flags", "summary"],
    "additionalProperties": False,
}

SYSTEM = (
    "You are a bank fraud analyst. You receive a JSON list of transactions "
    "(amounts are integer cents). Flag suspicious patterns: bursts of large "
    "withdrawals in a short window, amounts just under round thresholds "
    "(structuring), rapid in-and-out transfers, or activity far outside an "
    "account's normal pattern. If nothing is suspicious, return an empty "
    "flags list. Reference real transaction ids only."
)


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
    client = anthropic.Anthropic()
    response = client.messages.create(
        model=MODEL,
        max_tokens=2048,
        system=SYSTEM,
        output_config={"format": {"type": "json_schema", "schema": ANALYZE_SCHEMA}},
        messages=[
            {
                "role": "user",
                "content": "Analyze these transactions:\n" + json.dumps(transactions),
            }
        ],
    )
    text = next(b.text for b in response.content if b.type == "text")
    return AnalyzeResponse.model_validate(json.loads(text))
