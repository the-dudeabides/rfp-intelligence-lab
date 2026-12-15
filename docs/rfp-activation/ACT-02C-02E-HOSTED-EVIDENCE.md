# ACT-02C–02E — Hosted acceptance continuation (2026-12-14 ET)

Status: PARTIAL / NO-GO for merge or production activation.
Acceptance only; no production access, canonical registry updates, schedule changes, commit drain or email sends.

## ACT-02B evidence reconciliation
Operator report run ACT-02B-2026-12-15T02-27-34-674Z: all 6 assertions passed; PIDs 40520 and 40517. Hosted readback observed the run's three claims and previous test records; the new harness and ACT-02B.md have not yet been pushed to the remote branch. Before pushing, review local files for credentials and integrate remote commits without overwriting them.

## ACT-02C — partial
- Preview deployment dpl_7evyvsYFdMg6hoCmMSQc7wB4GzML was READY at e414085ab9f5036be5d80ea032eb597fa2b5209f.
- Configured origin: https://rfp-intelligence-lab-git-feat-rfp-activa-66c3e4-joshhirsch-7930.vercel.app
- Branch-specific preview configuration verified: isolated registry/staging IDs and acceptance Supabase URL pcccjzfiidkulktblqmr, acceptance mode true, memory fallback false, commit drain false, Gmail authorization/live false. Shared preview/production safety values: writeback false, digest delivery false, authority supabase. No env modifications.
- GET /api/discovery/runtime-auth-diagnostic without app bearer: HTTP 401 application JSON Unauthorized.
- GET /api/discovery/staging/preflight without app bearer: HTTP 401 application JSON Unauthorized on configured alias; direct immutable hostname returns 403 configured-origin guard.
- Positive intake bearer diagnostic and staging preflight remain unexecuted. Connected Vercel fetch supports GET without caller headers only, and configured app bearer variables are sensitive. Use existing locally authorized Vercel CLI, exact alias, and securely supplied application bearer credentials. Do not store or print secrets.

## ACT-02D — fixture prepared, simulation pending
- Registry workbook 1EOi1bImMpaww8UxKEm5sAu-LlRiYsLTk2ctAAmCqjkQ, Discovery intake A1:Z1000: header only.
- Staging workbook 1oJL_Jeq5VeqGzTWJtXJdBxzwo-xPg-17epJlfw1s_k0, Discovery staging A1:Z1000 originally header only. Seeded exactly one synthetic zero-run fixture A2:N2, tag ACT-02D-SIM-001, run RFP-RUN-ACT-02D-20261214, request req-act-02d-sim-001. Readback exact digest, PENDING, empty ack timestamp and quarantine reason. This seed is an explicit preparation write, not a simulation side effect.
- Before simulation authority baseline (count / ordered JSON MD5): writer_state 1 / e21486ade8efa6cdc89718bbe6d74318; discovery_intake_claim 8 / 5dfdc5d931d2cb69846471f80acd745b; mutation_audit 26 / 598c67ea8c15826bb0d7274dc586dc12; digest_delivery_attempt 0 / d41d8cd98f00b204e9800998ecf8427e.
- Administrative pause true, writer mode paused, no owner/in-flight/uncertain mutation. Under pause the code classifies valid staging fixtures BLOCKED. Run two POST /api/discovery/staging/drain with coordinator bearer and JSON {"mode":"simulate"} while paused, verify BLOCKED, unchanged staging and intake cells and zero authority changes. For full read-only classification certification, test under temporary isolated acceptance-only operational authority (writer mode otherwise paused, commit drain off, no other writers) with before/after fingerprints scoped to the simulation interval; expect WOULD_QUEUE. Restore administrative pause true in finally, capture explicit pause restoration separately from simulation mutations. Never use commit mode.

## ACT-02E — hosted permissions and reconciliation
- Live migration history: 20261214193407 rfp_acceptance_authority_baseline_e414085 (consolidated baseline) followed by 20261214193426 rfp_acceptance_rpc_privilege_hardening.
- 20/20 public rfp_* functions service_role EXECUTE; 0/20 anon and authenticated EXECUTE. ACL owner postgres and service_role only; four rfp_authority tables RLS enabled. No digest attempts.
- Existing hardening SQL copied from hosted migration history into repository under the same original version and name; commit aa3c4438fa73bfd03e44ed78a732f3a55e206503. No new SQL executed or migration applied. Do not duplicate the consolidated acceptance baseline in the normal migration chain. Fresh migration replay and CI still must be certified.
- Final release gate: commit ACT-02B artifacts after checking credential redaction, verify candidate CI, capture authenticated positive/negative HTTP tests and staging replay fingerprints, reconcile all acceptance matrix rows. No merge or production changes authorized.
