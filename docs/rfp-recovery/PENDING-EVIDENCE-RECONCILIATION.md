# Pending Evidence Reconciliation

**Incident:** `RFP-EXCEPTION:2026-12-12T07:00-05:00`  
**Run reference:** `RFP-RUN-20261212-0700-01`

## Known context (not fabricated records)

- Registry at 33 opportunities; no inserts/updates that run.
- One new unverified lead; three staged leads rechecked.
- Digest suppressed (correct).

## Procedure

1. Obtain structured payloads from ChatGPT for Dec 11 and Dec 12 runs (JSON per intake contract).
2. Run `reconciliationPreview()` locally or via engineering script with live **read-only** snapshot.
3. Produce dry-run report: each `requestId` → `WOULD_COMMIT` | `NOOP` | `BLOCKED`.
4. Josh reviews blocked rows (duplicates, qualification, manual decisions).
5. Append approved rows to `Discovery intake` with Status `PENDING`.
6. Run coordinator once in maintenance window.
7. Verify receipts and dashboard parity before digest.

## Authorization

No production mutations until explicit Josh authorization after dry-run review.