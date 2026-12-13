# Execution Ledger

## Historical evidence

- Baseline commits `1345f9e` … `9aa20d2` documented in mission brief.
- CP05 / ENG docs describe prior supervised writer barrier.

## Current verified evidence (this sprint)

- 228 vitest cases pass locally including recovery acceptance mapping.
- New APIs wired in `server.ts` → `recovery-gateway.server.ts`.

## Assumptions

- ChatGPT can append to a dedicated worksheet via existing Sheets connector.
- A dedicated Google machine account refresh token can be stored in Lovable secrets.

## Architectural decisions

- Sheets staging inbox as primary transport; HTTP intake as optional narrow endpoint.
- Coordinator uses existing `guarded-ingestion` + `ingestion-planner` before any Sheets append.
- Digest email HTML remains outside this repo; eligibility planner supports existing design.

## Engineering completed

- Intake schema, queue writer, coordinator, digest planner, reconciliation preview, docs.

## Engineering outstanding

- INT-02 Sheets orchestration + digest delivery plan worksheet; hosted coordinator cron wiring; worksheet creation; secret provisioning; pending evidence payloads; SCHEDULED acceptance.

## External dependencies

- Josh: secrets, worksheet setup, merge/release authorization.
- Darian: optional auth UAT.
- ChatGPT: evidence handoff + automation instruction update.

## Production authorization requirements

- Merge, deploy, ingestion activation, reconciliation, digest resumption — explicit Josh GO each.