# HPH-RFP-DAR-01C | Phase 2 opportunity detail simplification

Baseline 6340817077cf195d5fc2ac5383ba7b87b64beb01. Preserve Phase 1 decisions, compact source links, Pacific deadlines, working-budget semantics and the existing single writer. No schema or registry data changes.

- Review cards have three distinct facts (Deadline, Budget, Project timeframe); the Pursuit and advanced tables have separate Budget and Project timeframe columns. The compact active/due lists retain their separate timeframe summary.
- Shared Budget/Notes controls invoke the existing guarded exact-record actions. Edit budget and Add Notes/Edit notes sit together; Edit timeframe is independent. Original issuer budget and evidence are retained in the edit context and canonical audit; normal presentation omits redundant provenance. Hide editor controls on disallowed lifecycle/read-only/unclean registry.
- Only actual manually entered notes render under Notes; ingestion/system notes remain available only in the advanced research/evidence view. Remove Key considerations and verify no redundant Full recorded scope. Retain official View RFP and scope summary.
- Staffing displays the adaptive principal-plus-delivery-role summary and actual roles, not internal pricing assumptions, generic cautions or duplicate timeframe. Retain a concise conditional eligibility warning where the notice actually restricts individual staffing; do not change staffing calculations or handoff.
- Verification: fixture-based writes for Budget, Note, Timeframe through the same guarded request contract, exact record identity, independent persisted values, cancel, legacy issuer budget retained, read-only access, decision/route regression. Authenticated production checks open/cancel editors, no real RFP records changed. Scope expansion, email parity and ranked Team Builder are later phases.

## Production observation / follow-up
AORN's historical exact source-bound period marker was recorded as a NOTE event, not a reviewer note. Suppress ONLY evidence-only validated historical markers from Notes; preserve all raw history for timeframe derivation and Activity, leave real/mixed notes visible, and keep guarded expectedNoteRun tied to the actual latest event. Add regression coverage for evidence-only, mixed and ordinary notes.
