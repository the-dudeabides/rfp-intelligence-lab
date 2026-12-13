# Gap Analysis

| Requirement | Status | Notes |
|-------------|--------|-------|
| Dashboard OAuth + decisions | IMPLEMENTED AND VERIFIED | Local tests; hosted OAuth UAT requires Josh/Darian |
| Digest deep links | IMPLEMENTED AND VERIFIED | `email-deep-link.test.tsx`, digest OAuth tests |
| Archive list filtering | IMPLEMENTED AND VERIFIED | `9aa20d2` |
| Pure ingestion planning | IMPLEMENTED AND VERIFIED | `ingestion-milestone.test.ts` |
| Guarded ingestion transaction semantics | IMPLEMENTED AND VERIFIED | `guarded-ingestion.test.ts` |
| Env writer mode barrier | IMPLEMENTED AND VERIFIED | `registry-gateway.test.ts` |
| Browser-independent discovery transport | PARTIALLY IMPLEMENTED | HTTP intake + Sheets queue; ChatGPT must append or POST |
| Durable intake queue | IMPLEMENTED BUT UNVERIFIED | Needs worksheet + machine token in production |
| Authoritative coordinator writer | IMPLEMENTED (LOCAL + SQL) | Version-controlled migrations + Postgres acceptance; hosted apply NOT RUN |
| Discovery run completion manifest | IMPLEMENTED (LOCAL) | `discovery-run-completion.ts`; requires worksheet + ChatGPT protocol |
| Hosted digest delivery orchestration | IMPLEMENTED (LOCAL dry-run) | `POST /api/digest/deliver`; Gmail transport BLOCKED |
| Mutation receipt lookup | IMPLEMENTED BUT UNVERIFIED | API + sheet ledger |
| Digest delivery ledger | IMPLEMENTED BUT UNVERIFIED | Planner only; email send remains ChatGPT/automation |
| Pending evidence reconciliation (Dec 11–12) | NOT IMPLEMENTED | Awaiting structured evidence handoff |
| Scheduled runner POST acceptance | BLOCKED | ChatGPT runner lacks arbitrary bearer HTTP; use Sheets intake |
| Production digest during engineering | IMPLEMENTED | Suppressed in tests; planner distinguishes blocked vs zero |
| Josh/Darian live auth UAT | BLOCKED | Stakeholder sessions required |
| Lovable worksheet tabs | BLOCKED | Manual/Lovable spreadsheet setup |
| Machine refresh token | BLOCKED | Secret provisioning in Lovable |