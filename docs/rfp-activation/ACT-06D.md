# ACT-06D | Supervised insert gate, December 15, 2026

Production remains paused. No insert, claim, receipt, email or schedule change. Josh verified a connected read-only session. Darian's own session confirmation remains outstanding. Neither session authenticates the machine coordinator.

## Verified before a write

Production deployment dpl_EAXD2mToTehLANGCBeAqeVT4L9H8 at ce2c521b906535330fdb01280ff7bc42cfada096 uses the isolated production staging workbook. One PENDING row ACT06D-FSWVA-001, request req-act06d-fswva-20261116-001, run RFP-RUN-20261215-ACT06D-001. The [issuer RFP](https://friendsofswva.org/wp-content/uploads/2026/11/11.16.2026-Organizational-Strategy-Business-Planning-Initiative.pdf) has a $100,000 inclusive ceiling and December 16, 2026 noon EST deadline. Recheck amendments, uniqueness, deadline and payload immediately before any window. Stop if expired or changed.

All 15 tabs were read independently in A1:Z250. Dashboard contained 19 formulas including COUNTA on Opportunities and a dynamic array. Comparing recalculated output with its previous value can misclassify a successful mutation. Candidate fb0fef9 compares entered Dashboard formulas and literals in one grid read with effective values on operational tabs. Offline projection using those cell snapshots and staged bundle passed insert, recalculation, identical replay and formula-change detection. [CI](https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49476949397) passed build, types, 354 tests (40 skipped) and disposable migration certification. This evidence does not establish hosted machine connectivity.

## Operator check

Run node --test tools/act-06d-preflight-checks.mjs for offline checks. For hosted checks use node tools/act-06d-preflight.mjs in an authorized operator process with the production coordinator bearer provided privately as RFP_ACT06D_PRODUCTION_COORDINATOR_SECRET. Never use preview settings or put credentials in arguments, logs, chat or files. The utility sends only diagnostics, staging preflight, receipt lookup and a simulation expected to block while paused. A successful result does not prove write permissions. The simulation exposes only a generic BLOCKED classification. Check the independent Supabase pause separately.

## Release and reconciliation

Require release approval for the new code. Verify the deployed SHA and rerun paused checks. Do not run the old coordinator on this insert. Keep scheduling, Gmail and digest delivery disabled. Require a single matching pending row and no other eligible intake jobs. The generic coordinator can process multiple jobs. Confirm an immediate pause restoration path before allowing a bounded window. Restore pause in cleanup even on timeout, then restore disabled flags. Do not retry ambiguous outcomes.

| Tab | Before | Expected after (data rows) |
| --- | ---: | ---: |
| Opportunities | 33 | 34 |
| Qualification | 27 | 28 |
| Evidence | 43 | 44 |
| Activity | 54 | 55 |
| Search runs | 11 | 12 |
| Discovery intake | 0 | 1 COMMITTED |
| Mutation receipts | 0 | 1 verified coordinator receipt |

Check every prior row, exact appended values, unchanged Dashboard inputs and recalculated outputs, unchanged Sources, Profiles, Writer coordination, Discovery run manifest, Digest ledger, Digest delivery plan and Digest delivery queue. The staging manifest is not a canonical manifest. Expect only staging acknowledgment fields to change. Require one completed claim, one authoritative mutation begin and commit for the same owner and fence, an idle paused writer and no delivery attempts. No production certification until all checks pass.
