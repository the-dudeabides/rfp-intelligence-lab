# Workstream A budget intelligence

- Add a typed, client-only pilot dataset keyed by the five exact canonical IDs, preserving supplied amounts, caveats, evidence and open questions.
- Add a budget-intelligence read model and decimal-safe scenario calculator with strict validation and no connection to canonical budgets or totals.
- Extend each existing opportunity detail expansion with issuer budget, illustrative pricing, provenance, research gaps and an ephemeral manual research brief; include a no-pilot state for every other record.
- Add focused tests for exact-ID matching, the pricing formula, invalid inputs, research interactions and unchanged published-ceiling/commercial metrics.
- Run focused and full tests, typecheck and lint; inspect the live preview, then commit and publish the verified main-project change.

## Technical boundaries

All additions remain in frontend components, a static data module and pure calculation helpers. No registry/API handlers, persistence, scheduled work or external requests will be added or changed.
