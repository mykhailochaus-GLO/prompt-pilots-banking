# UC4 — Ops dashboard with Claude-powered suspicious-activity analysis

> As a bank ops analyst, I want a real-time view of all accounts and recent
> activity, so that I can spot problems before a customer has to call in.

This use case also carries the rubric's **"Claude-API-powered"** requirement
("catch suspicious activity" from the problem statement). Read `CLAUDE.md`
first.

## Files you own

- `backend/app/routers/ops.py` — replace the 501 stubs
- `backend/app/services/claude_client.py` — implement `analyze_transactions`
- `frontend/src/pages/OpsDashboardPage.tsx` — replace the placeholder
- New test file: `backend/tests/test_ops.py`

## Prerequisite

Copy `backend/.env.example` to `backend/.env` and set `ANTHROPIC_API_KEY`
(get one from the team lead). Everything except the Analyze button works
without a key.

## Backend — step 1: `GET /api/ops/overview`

Response models `OpsOverview` / `OpsAccountSummary` exist in `app.schemas`.

1. Load all accounts ordered by id.
2. `total_accounts = len(accounts)`; `total_balance = sum(a.balance ...)`.
3. For each account load its 5 most recent transactions
   (`order_by(Transaction.created_at.desc()).limit(5)`).
4. Return `OpsOverview(total_accounts=..., total_balance=..., accounts=[
   OpsAccountSummary(account=a, recent_transactions=txs), ...])`.

## Backend — step 2: Claude client (`app/services/claude_client.py`)

Implement `analyze_transactions(transactions: list[dict]) -> AnalyzeResponse`
using the official SDK (already installed). Use **structured outputs** so the
reply always parses:

```python
import json
import anthropic
from app.schemas import AnalyzeResponse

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


def analyze_transactions(transactions: list[dict]) -> AnalyzeResponse:
    client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from env
    response = client.messages.create(
        model=MODEL,  # "claude-opus-4-8", defined at module top
        max_tokens=2048,
        system=SYSTEM,
        output_config={"format": {"type": "json_schema", "schema": ANALYZE_SCHEMA}},
        messages=[{
            "role": "user",
            "content": "Analyze these transactions:\n" + json.dumps(transactions),
        }],
    )
    text = next(b.text for b in response.content if b.type == "text")
    return AnalyzeResponse.model_validate(json.loads(text))
```

Notes for the agent:
- Model is `claude-opus-4-8` (constant `MODEL` already at module top).
- Do NOT pass `temperature` or `budget_tokens` — removed on this model.
- Serialize transactions compactly: `id`, `account_id`, `type`, `amount`,
  `created_at` (ISO string) only — never ORM objects.
- If there are more than ~200 transactions, send only the most recent 200.

## Backend — step 3: `POST /api/ops/analyze`

1. If `not claude_client.is_configured()`:
   `raise HTTPException(503, "ANTHROPIC_API_KEY is not configured")`.
2. Query transactions (filtered by `payload.account_id` when set), newest
   first, limit 200; convert to compact dicts (amounts stay integer cents,
   `created_at.isoformat()`).
3. Call `claude_client.analyze_transactions(...)` and return the result.
4. Wrap the call: on `anthropic.APIStatusError` raise
   `HTTPException(502, f"Claude API error: {e.message}")`.

### Tests (`backend/tests/test_ops.py`)

- overview: seed rows via the DB session → correct totals and per-account
  recent transactions (max 5, newest first)
- analyze without key: `monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)`
  → 503
- analyze happy path: `monkeypatch` `claude_client.analyze_transactions` to
  return a canned `AnalyzeResponse` → 200 with the same payload
  (don't call the real API in tests)

## Frontend — step by step

Rewrite `frontend/src/pages/OpsDashboardPage.tsx` using `getOpsOverview`,
`analyze`, `formatCents` from `../api/client`.

**Role scoping**: nothing to do — `App.tsx` already guards the `/ops` route
so only the `ops` role (see `src/auth.tsx`) can reach this page. Customers
are redirected to their own account view.

1. **Stat tiles**: a row of soft-gray (`#f4f4f4`) cards — Total accounts,
   Total balance (`formatCents`), Flags found (after analysis).
2. **Accounts table**: one row per account (owner, balance, count + preview of
   recent activity). Auto-refresh every 5 seconds via
   `setInterval` in `useEffect` (clear it on unmount) — this is the
   "real-time" requirement.
3. **Analyze button**: pill button "Analyze with Claude". While pending show
   `CircularProgress` ("Claude is reviewing transactions…"). On success:
   - show `summary` in an info Alert
   - render each flag as a Card: severity `Chip`
     (high → red `#e23b4a`, medium → orange `#ec7e00`, low → gray),
     account owner + id, the `reason`, and the involved transaction ids
   - highlight flagged accounts in the table (e.g. left border in the
     severity color)
4. **Errors**: 503 → Alert "Claude API key not configured"; other errors show
   the backend `detail`.

## Acceptance criteria

- [ ] Overview shows all accounts + recent activity and updates without a
      manual reload (5s polling)
- [ ] "Analyze with Claude" returns structured flags; on seeded data the
      burst of three large withdrawals on Carol's account gets flagged
- [ ] Missing API key degrades gracefully (503 + clear UI message), the rest
      of the dashboard still works
- [ ] Claude never breaks the UI: response is schema-validated server-side
- [ ] `uv run pytest` fully green (no real API calls in tests)

## Manual test script

1. `cd backend && uv run python -m app.seed`; set the key in `backend/.env`.
2. Start both servers; open Ops Dashboard → totals and 3 accounts visible.
3. In another tab do a UC2 deposit (or `curl`) → row updates within 5s.
4. Click "Analyze with Claude" → Carol's withdrawal burst is flagged with a
   sensible reason and severity.
5. Remove the key from `.env`, restart backend, click Analyze → friendly
   "not configured" message; dashboard still shows data.
