# RFP-ENH-02 Phase 4 | Gabby operator onboarding and controlled pilot
Status: development / pilot preparation, 2026-12-30 ET. Not permission or deployment approval.
Source: Dec 28 Josh/Darian meeting, 21:57–22:24 and 38:57–39:47 (Fireflies transcript 01MAB574ACP0SFY126W9XEW1QK); human decision at 28:47–29:10.

## Operating model
Gabby is the proposed primary RFP operator; Josh and Darian retain decision and approval authority. Start with an RFP-module-only pilot, with no automatic grant to the proposal budget, general Mission Control, Gmail, admin, or other client workspaces. Confirm Gabby's availability and identity before provisioning; use an individually authenticated account, never a shared account or impersonation. No access change is made by this document. Darian/Josh approve actual permission matrix and invitations separately.

| Capability | Proposed pilot operator | Josh/Darian |
|---|---|---|
| Review permitted opportunities, source, criteria, deadlines, team suggestions | Read | Read |
| Flag evidence gaps, add proposed notes, recommend pursue/decline | Only after approved scoped authorization | Review/decide |
| Change canonical pursuit decision or submission status | No | Explicit verified decision |
| View/assign consultants | Suggestions only; assignment change requires approval | Explicit save with receipt |
| View internal pricing, rates, margins or compensation | No by default | Role-authorized HPH Hours Builder |
| Email, Google OAuth, service credentials, discovery controls, permission management | No | Existing authorized paths only |

## Operator checklist
1. Three times weekly (proposed Mon/Wed/Fri; agree actual times): review new and due-soon opportunities, verify official source/date/timezone/eligibility and capture evidence gaps. Don't mark unknown as verified.
2. Prepare a prioritized short list: confirmed facts, open questions, fit, proposed principal/team, deadline, recommended next action, and named decision owner. Recommendations are not pursuit decisions.
3. Twice weekly Darian review (proposed Tue/Thu; agree times): review queue, resolve handoff, agree pursue/decline and owner; log actual approved action separately from recommendation. Keep proposal status separate from draft and actual submission.
4. Escalate uncertain writes, expired/ambiguous dates, missing documents, external outreach and pricing exceptions; no automatic retry on ambiguity. AORN remains on hold.
5. Josh/Darian confirm current team and budget authority in HPH Command Hub; do not duplicate rates or hours. Proposal style knowledge handoff uses only approved examples; no client data outside permitted scope.
6. Draft-only handoffs require the separately gated Phase 2D original-thread verification. Never send Gmail, create new permissions, or infer an issuer submission.

## Pilot acceptance and release gates
- Role matrix approved; independently authenticated Gabby in isolated non-production or explicitly authorized live read-only session; verify denial to commercial/admin/other tenant surfaces, including direct API/URL access. No bypass or impersonation.
- Applicant test fixtures are synthetic and isolated; no fabricated live opportunities/records. Recommendation is not a decision; no auto-pursuit. Check keyboard navigation, filter continuity, shared read visibility, exact owner/role audit and failure states.
- Reconcile operator onboarding cadence and escalation owner with Darian; record completion in shared tracker only when independently verified; no email without Josh approval.
- Production remains untouched until separate release gate: full isolated CI, permission review, exact deployment/managed DB/release pin reconciliation, and genuine discovery acceptance as required by Josh. No discovery automation changes. No reliance on Phase 2D unreleased routes.
- Exit: supervised pilot signoff, independent role/session evidence, audit trail, and documented rollback/revoke plan. Until then all grants and pilot launch remain pending.
