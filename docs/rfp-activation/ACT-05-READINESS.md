# ACT-05 readiness | December 15, 2026 ET

**NO-GO.** PR [13](https://github.com/the-dudeabides/rfp-intelligence-lab/pull/13) remains unmerged. No activation is authorized. The Git commit containing this document identifies the runner. Record the exact candidate with its operator transcript and independent readback before approval.

## Evidence boundaries

The [first implementation](https://github.com/the-dudeabides/rfp-intelligence-lab/commit/4423001d1d39885084f36fbaf09a304ab1a3850b) passed build, TypeScript, eleven ACT-05 tests, ten migrations and the independent connection/stale release test on PostgreSQL 17 in [CI](https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49469083118). The full run failed an older mock which supplied a missing header. This candidate fixes that mock and adds both fixture paths under simulation. Require both new jobs green before execution.

Production alias rfp-intelligence-lab.vercel.app points to dpl_8ECqRSMjRWQkfTGcjSPWsjVhnwbA at [8b4e242](https://github.com/the-dudeabides/rfp-intelligence-lab/commit/8b4e242c09dbedfdc64de905b58d7004732e8ef7), verified identical to main by comparison. PR #17 brought HPH auth and design changes. Preserve those changes and revalidate merged-tree login, package.json and registry-gateway.server.ts before release. Do not promote the branch preview.

Acceptance pcccjzfiidkulktblqmr started paused at fence 7 with 27 audit events, 6 claims and 2 delivery attempts. No prior ACT-05 requests found. Registry 1EOi1bImMpaww8UxKEm5sAu-LlRiYsLTk2ctAAmCqjkQ, staging 1oJL_Jeq5VeqGzTWJtXJdBxzwo-xPg-17epJlfw1s_k0. Both fingerprints are pinned in the fixture module. Use only https://rfp-intelligence-lab-git-feat-rfp-activa-66c3e4-joshhirsch-7930.vercel.app in joshhirsch-7930/prj_W5XfRBjgFfFSg5Cvb6YUgP29wyYt. Operator approval is per request via coordinator bearer and intake HMAC over purpose, workbook, candidate SHA, kind, checkpoint and 90-second expiry. No persistent preview flags to toggle. Require Vercel preview, exact branch, acceptance mode, fixed targets, general switches off and operator-controlled pause. Do not use old previews.

## Lifecycle and limits

- One UUID owner/window per invocation. Supabase alone grants authority. Check idle advisory, avoid writing it. Require completed intake claim with matching digest. Claim RPC may reserve a missing identity. If it does, stop and reconcile the orphan before any further work.
- Strict ordered queue JSON, schema and global request uniqueness. A signed PROCESSING marker records a validated intent. Check complete workbook before mutation and compare the expected workbook after a single RAW values batch. Independent edits between check and update cannot be prevented by Sheets. Require an exclusive window including human editors. No simultaneous staging drain.
- Only after committed authority or authoritative replay plus exact projection can a terminal proof be signed. Terminal status follows receipt readback. Receipt HMAC uses the server-side service credential with domain separation. Key rotation or later changes to the current opportunity require history reconciliation. Historical unsigned receipts, stale or unbound processing and matching data alone cannot authorize success. A prior insert superseded by revision is checked in history, never reinserted.
- Only verified inserts with a complete manifest can seed a plan. No new plans for zero results, revisions, partial or failed runs. Reconcile missing plans manually before enabling delivery. No automatic backlog replay. This pilot supports one insert per canonical search run. Confirm upstream manifest/ID semantics before extending to multi-opportunity submissions.
- Partial and lost-provider responses are fault simulations only. No destructive hosted failure injection. No actual Gmail. A killed operator process or connection loss may prevent finally cleanup. Independently check pause before any retry.

## Operator acceptance and readback still required

Use tools/act-05-hosted-cert.mjs with the exact CI-passing SHA in the existing authorized operator shell. No secrets in arguments or transcripts. Require clean paused baseline, historical data fingerprints and absent requests before release of pause. The supervisor holds one lease during a competing call. Then verify each prepare, commit without receipt, repair and completed replay. Stop on first anomaly. Inspect before any rerun.

Independently verify req-act05-insert-001 and req-act05-revision-001 each have one COMPLETED claim, one mutation_begin and one committed at matching owner/fence, one signed receipt after commit and one terminal queue row. Expect Opportunities and Qualification each 1 row, Evidence and Activity each 2, Search runs 3, intake 5 and receipts 3 excluding headers. RFP-ACT05-FICTION-001 remains one identity, version 2, deadline 2027-02-08. Compare every earlier row, both staging records, all digest tables and ledger, and unchanged tabs. Require final pause, no owner/inflight/uncertainty, disabled flags and latest READY alias.

## Production prerequisites and rollback

Production knlbupzwcehswsuaffpj is paused, fence 0, empty audit, three RLS tables. The 16 shared public RPC bodies match after line-ending normalization. Production lacks discovery_intake_claim table and rfp_discovery_intake_claim, rfp_discovery_intake_claim_existing, rfp_discovery_intake_recover and rfp_discovery_intake_transition. Require separate approval of exact schema delta and privilege hardening, then verify 20 service-only RPCs, 4 RLS tables, pause and probe. Historical migration application hashes have not been attested by production. Preserve the baseline below and take an approved backup before schema work.

1. Require login and digest deep-link UAT individually for Josh and Darian. Both appear in production digest configuration. Sensitive login allowlist contents were unavailable. Neither receipt of a live test nor consent is inferred. Separately approve named recipient, sender, test content and scope before any live Gmail.
2. Keep automation 6b19b0b42e148191a99ca8fac93afd3c at daily 07:00 America/New_York read-only maintenance. Inventory missed runs and original evidence, sort published budgets first, retain undisclosed leads, deduplicate against canonical IDs, normalized issuer/scope, official URLs and aliases. Reverify deadlines, disposition and versions.
3. After exact release approval only, pin integrated release and canonical sheet 1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM. Keep acceptance off, drain, delivery, Gmail tests and cron off. Require production staging identity before any drain. For one supervised verified insert with complete manifest and no other pending commands, change RFP_WRITER_MODE paused to intelligence and RFP_ENABLE_WRITEBACK false to true, confirm deployment, unpause briefly, invoke once, restore pause and switches. Reconcile all rows, receipts, claim and audit before expanding. No schedule or delivery changes included in this first window.
4. On mismatch stop callers, pause authority, disable cron, drain, writeback and digest, set writer mode paused, confirm active deployment flags. Preserve logs, projections, receipts and authority state. If needed restore the pinned known-good production deployment with flags verified. Code rollback does not reverse database or workbook writes.
5. Compare before/after including human decisions. For a quarantined request require current fence and documented exact external proof before operator reconciliation as committed_external or aborted_external. Partial or uncertain effects remain frozen. Never delete history, force release, replay blindly or clear uncertainty by resetting authority. Recheck pause, hashes and audit before deciding on a new window.

## Production A:Z values baseline

SHA-256 of unformatted row arrays, empty interior cells normalized to empty strings. Counts exclude the first row. These are data fingerprints, not formatting backups.

| Tab | Rows | SHA-256 |
|---|---:|---|
|Dashboard|42|025da202aee638dc1d73ac75842c25e46324969952a9065dede680a85dcf7a27|
|Opportunities|33|cb8902993769c37f4a8270ef6063f0c321119dba5d4e2557b29bca8cd0621b47|
|Qualification|27|a52dbca9f96ab315370534a9ab8e991e676390760027e6aefe80d0a0b33f65a1|
|Evidence|43|262e9088d34f4e94b168f0b650e3c86333d8f4c5bb4ea4bb9d8719d75b14adbe|
|Search runs|11|594e99bc68ad69a3e144339b2f6b036abc6fd622b615fd83cf0619af5ef92a1d|
|Sources|8|9eae3162997c419baa6b42d4531155c2d8bc364ab616b890ab0ffe857ea3d594|
|Profiles|1|842dad75ff02bb01a0b86506591520da48e2975e6fc05a50db94925181bb0478|
|Activity|54|c165583ff1a8ef3cf81fdb2f65faa25ff568f7f7e4506ffb589d29f054e73623|
|Discovery intake|0|a59df0c5f9fb8229929580a694906eb828fe2ceac2b63dd360ad48096e6ecd14|
|Writer coordination|1|a968b13af16910435c33738c823b61eeb7deb61af7fe9b0fb6b42a0df9581f42|
|Mutation receipts|0|133d84f4441e5cd1a136f22f03e5aa04dbfbce73ba4f8c945b7c4f320fc2bdda|
|Digest ledger|0|17625ea374275ae9780d181176d7a3f47a4c6abc4262d93e3390c1c07d630757|
|Digest delivery plan|0|730cf1fe2a451e27430ef381fe5c435446f1a8e77737640ce5d665a26d5ab068|
|Discovery run manifest|0|c8f48f015ce70c0fdd55f41e0b50099f2656ddc7ea675f70857a7fc704d46902|
|Digest delivery queue|0|f4eb9b24c7c426c496e0126f7a11e3d42dccf35afcc233388c79cec16a53a07c|

## Disposable chain SHA-256

- 20251213040000_rfp_authority_schema.sql  6e737239059e8c7f7ce323f53d8ed0ec753f72ec9067cccccfa63828ee066b18
- 20251213040001_rfp_authority_rpcs.sql  884635c821bb93cebeb395a048b07985a3b69cfd76032c208b3421f7d094c308
- 20251213050000_rfp_authority_auth_defects.sql  d02cb8080bc051b1984915e8b5200c0a42d3c53c8e84513c4a35d78fa496cc9f
- 20251213060000_rfp_authority_admin_pause_enforcement.sql  a1df2a0dee90cc2afd53a929e3770bd5ec2bc4dbc987fb9768734dc7f684221a
- 20251213120000_rfp_authority_readiness_diagnostic.sql  8add34739877a7799c569b353f33775c95d27f4cbe7023f0e19b561c47036cc1
- 20251213210000_rfp_digest_delivery_authority.sql  e7936d7bc3c03ce73cca9413cbb45389e6e98828e91decc1855234186ca1b0b3
- 20251213220000_rfp_digest_delivery_transactional_corrections.sql  85bf81df1508f0cf8d2cbd3c789257104fd7f2a3a6aeb33ced6792c04e58d021
- 20251214130000_rfp_discovery_intake_authority.sql  c48aece39c96c91eea223a8e6746fd3a41d27551ac5e22ad4bacbd3509dc2b33
- 20251214140000_rfp_discovery_intake_execution_semantics.sql  691216687a39fb77e63d319de7264efe7f0b4aa8de0f94112b447b2f422903f8
- 20261214193426_rfp_acceptance_rpc_privilege_hardening.sql  b6d0953b81c76c467f17eba8ae9d69d33c9fa08efcc9b097600c9d626ec77a65
