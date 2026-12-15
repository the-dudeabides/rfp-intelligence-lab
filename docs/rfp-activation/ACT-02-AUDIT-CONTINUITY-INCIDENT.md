# ACT-02 incident: hosted acceptance audit continuity lost

2026-12-14 ET. Acceptance-only project pcccjzfiidkulktblqmr.

- Before the reported local regression, independent hosted readback showed 8 discovery claims, 26 audit records, zero delivery attempts and writer paused at fence 8.
- Post-regression readback showed 0 discovery claims, 1 audit record, 0 delivery attempts, expired coordinator scheduled lease at fence 1, administrative_pause=false, no in-flight/uncertain mutation. Prior records not present. The timing and source code are consistent with resetWriterAuthorityState having run from the legacy PostgreSQL regression suites; exact invoking process not independently established.
- Directly restored administrative pause using existing rfp_set_administrative_pause RPC, verified true; expired idle owner remains, no active lease or uncertain/in-flight mutation. No recovery of lost historical rows attempted.
- Both acceptance Sheets remain unchanged since fixture preparation: one PENDING ACT-02D-SIM-001 staging fixture, intake header only.
- Previous repository evidence of ACT-02B remains, but database continuity is not certified. Re-run the explicit non-destructive ACT-02B gate after integrating guard changes; record new tagged evidence and verify state again. Do not present reconstructed evidence as original audit records.
- Runner safety fix: throws rather than exits from an active pause window; verifies restoration and uses a post-toggle fingerprint baseline; validates application JSON/HTTP and scope; full PASS requires independent Sheets readback.
- Legacy reset suites now require RFP_DISPOSABLE_TEST_DATABASE_URL (localhost only) and RFP_ALLOW_DESTRUCTIVE_POSTGRES_TESTS=true. Non-destructive ACT-02B explicitly invoked via npm run test:act-02b:postgres (or RFP_ACT_02B_CERTIFY=true); ordinary npm test no longer selects hosted ACT-02B.
- No production changes, merge, schedule changes, or email. Overall NO-GO until retest, positive hosted runtime & simulation evidence, and new candidate CI.
