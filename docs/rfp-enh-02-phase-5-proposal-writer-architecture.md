# RFP-ENH-02 Phase 5 | Mission Control proposal writer architecture
Status: architecture planning only, 2026-12-30 ET. No corpus ingestion, model calls, external transfer, production changes or new permission grants.
Meeting source: Dec 28 47:04–49:02 (Fireflies transcript 01MAB574ACP0SFY126W9XEW1QK). Darian described an integrated proposal-writing capability grounded in historical HPH proposals (100 is an aspiration, not an indexed count), with Hours Builder authority and human review.

## Architecture
| Boundary | Authority and contract |
|---|---|
| RFP Lab | Canonical opportunity ID, verified issuer/scope/deadline/source, human pursuit decision; read-only proposal context snapshot with version and provenance |
| HPH Command Hub / HPH-BD-03C | Single canonical workspace, team roles and revision, hours/expense/fee model and accepted budget snapshot; never duplicate calculation engine; proposal writer receives only explicitly approved client-facing figures |
| Approved proposal corpus | Document ID, version, owner, rights/approval, date, client confidentiality, source location; segregate client-specific confidential material and reusable approved boilerplate; metadata-only inventory first |
| Retrieval and drafting | Access-controlled retrieval against approved corpus and current RFP artifacts, enforce per-workspace permissions before retrieval, source IDs and citations, distinguish quote/paraphrase and unknown; no unapproved model providers or credentials |
| Human approval | Versioned draft, requirement coverage/exception checklist, source-linked factual claim review, team and budget snapshot revision, explicit Josh/Darian review; drafts and actual submissions separate |
| Export | Approved HPH template/docx, format validation, no rates/margins/internal hours unless explicitly required and approved; no send or automatic submission; Phase 2D draft-only handoff only after independently verified actual submission and its release gates |

## Proposed data flow
Opportunity snapshot -> requirement extraction with page/section references -> approved reusable material and verified team biographies -> read-only accepted budget snapshot via HPH-BD-03C -> section outline and grounded draft -> requirement and sensitive-data checks -> owner review/versioned approval -> controlled export. Unknowns and conflicts surface as blocking review items instead of invented facts. No auto-pursuit, auto-send or submission.

## Phased implementation after architecture review
5A: inventory/rights catalog, approved templates (including past successful proposals only when entitled), client-specific confidentiality tagging; baseline rubric and separation tests. No presumed access or claim about corpus count.
5B: disposable proof of concept using authorized sanitized fixtures; extraction matrix, retrieval provenance, revision pin and source-based outline. Verify cross-workspace access denial and prompt-injection resistance (source text is untrusted).
5C: draft editor/versioning; section-specific generation, budget authority integration with existing HPH-BD-03C contract once independently verified; fail closed if workspace/revision or authorization stale. Record source and budget revision, no raw internal economics in draft.
5D: human signoff, export in approved HPH formatting, provenance and compliance report, real authorized pilot only; independent QA and rollback before any production integration.

## Acceptance rubric and integration contract
- Every mandatory RFP item has a source/requirement ID and a response or explicit unresolved gap; citations trace to an authorized document version.
- Every person, qualification, past performance claim and figure is grounded and reviewed; team role is not availability/consent. No hallucinated submissions, bios or case studies.
- Budget: exact approved fee/currency/payment schedule/expense presentation matches canonical accepted HPH-BD-03C revision. Stale/mismatched revision blocks final export until reapproval. Internal costs, rates, margins, compensation and breakdown excluded by default. If issuer explicitly requires breakdown, record approved disclosure.
- Draft version pins RFP, team and budget revision, template, evidence IDs, model/config if later approved, author/reviewer and disposition; reapproval after material revision.
- Test synthetic fixtures for wrong tenant, revoked permissions, malicious RFP content, stale budget, missing requirements, conflicting evidence, blocked export, and correct template output. No production test records or changes to discovery.
- Release gates: dependency reconciliation first, separate approved architecture and data-access review; exact CI/preview and authenticated shared persistence; secure runtime and production pin protection; independent genuine unattended discovery acceptance as required; deployment/rollback plan. Phase 5 architecture does not authorize implementation or releases.

## Open decisions
Josh/Darian: approve the initial corpus inventory/rights owners and style rubric; determine which approved proposal templates can be referenced; agree client-facing budget disclosure and final approval owner. Engineering: reconcile HPH-BD-03C exact existing interface, no speculative endpoint, no competing budget store; confirm phase 2D handoff remains a separate release gate.

## Dec 30 dependency reconciliation
Shared HPH tracker row 58 reports BD-03C UI and BD-03D private draft persistence technical acceptance complete. Independently verified HPH Command Hub main e292e0f19ee8aca2697b09ec09152cf677a783db and canonical production READY dpl_7Ti5Zw1mxd47UJvKT2FZPHJy1dwe. That is a private draft authority, not an approved quote. Darian commercial policy, exact workbook and later approved proposal-safe projection/award handoff remain open. Do not consume draft economics as approved figures, invent an interface, or reopen completed Hub development. Reference: https://github.com/helping-people-help/hph-command-hub/pull/44 and https://github.com/helping-people-help/hph-command-hub/issues/43.
