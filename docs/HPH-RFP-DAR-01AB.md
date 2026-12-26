# HPH-RFP-DAR-01A/B | Baseline and decision integrity

Baseline: 2026-12-26, main e88ae53894da95016a7d05b2d9ac13c4103875ce. The production alias and existing daily discovery release pin matched that commit at the initial read. Read-only canonical registry: 123 opportunities, 177 Activity rows. Alpharetta's latest manual decision is Pursue; repeated same-decision AORN events exist in the history. No production decision was changed for this audit.

## Reconciliation
- PT deadline and compact budget formatting, working budget synchronization (UX-11), adaptive principal-led staffing (UX-12S), navigable exact-set KPIs and Awaiting your decision (UX-13/14), separate editable timeframe (UX-15), reversible decisions (UX-08), and contextual Team Builder handoff (UX-10) already exist. Preserve them.
- Direct review buttons already submit an authenticated guarded POST without extra confirmation. SHARE-07 provides verified user-activation/recipient-bound one-click manual share decisions. Legacy and untrusted digest links must retain explicit confirmation; OPS-04 separately owns digest parity.
- Remaining presentation gaps: selected decisions were not visibly selected and the default Opportunities review lacked an active list beneath its pending queue. A fresh same-action request could append another equivalent event. Correct these narrowly.
- Phase 2: simplify timeframe/budget hierarchy and research/considerations notes; UX-18 owns View RFP labels.
- Phase 3: source-grounded expanded scope.
- Phase 4: unify Share and scheduled digest presentation, including timeline and staffing.
- Phase 5: preloaded ranked consultant recommendations and embedded same-workspace assignments.
- Phase 6: Darian stakeholder acceptance and closeout.

## Acceptance
- Existing dashboard counts and navigation continue to use exact same canonical sets. Add Active opportunities below Awaiting your decision on the default Opportunities workspace, not the deliberately simplified Overview.
- Saved action is shown in the compact active/pursuit/archive UI; selected review action remains visually distinct when disabled, and other permitted options remain usable.
- Same-action replay with fresh request ID returns the already verified run only after existing authentication, authority, expected version/run and lifecycle checks. Preserve all history, signed receipts, and writer behavior.
- Test record move, canonical fresh mount and selected state, no same-action duplicate append, existing restore/lifecycle/error controls, and full CI. No test mutation of real RFP decisions.
