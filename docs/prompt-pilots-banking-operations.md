# Team Prompt Pilots — Domain: Banking Operations

## Problem statement: "Account & Transaction Ledger System"

A digital bank needs a backend system to manage customer accounts, move money safely, and catch suspicious activity.

## Use Cases

1. **As a customer, I want to open an account and see my current balance**, so that I always know where I stand financially.
2. **As a customer, I want to deposit, withdraw, and transfer money to another account**, so that I can manage my finances online. Two concurrent withdrawals must never both succeed if only one of them can be covered by the balance — an account must never go below its allowed limit due to a race condition, even under simultaneous requests.
3. **As a customer, I want to view my full transaction history**, so that I can track where my money went.
4. **As a bank ops analyst, I want a real-time view of all accounts and recent activity**, so that I can spot problems before a customer has to call in.

## Deliverable

A working system, end to end, that a live "customer" and a live "bank ops analyst" user could actually operate — plus an OpenAPI spec for the API.

---

## Grading Rubric

| Criterion | Pts | What to look for |
|---|---|---|
| Functionality — use case coverage | 15 | All required use cases work correctly when demoed live, including the Claude-API-powered one |
| Architecture diagram | 10 | Accurately reflects what was actually built (not an idealized version) and is clear enough that someone outside the team could understand the system from it |
| Frontend / usability | 10 | A real user could operate the app without narration from the team; it looks like something a client would accept |
| Effective use of Claude Code | 10 | Used across the stack (not just one layer), and the team can explain how what it built works when asked |
| Overall integration & polish | 5 | The system runs live as one coherent product, without the team patching bugs mid-demo |
