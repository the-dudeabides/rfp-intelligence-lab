import { classifyIngestionForDigest, planDigestDelivery, recipientRetryScope, type IngestionRunState } from "./digest-eligibility";
import {
  evaluateDiscoveryRunCompletion,
  type DiscoveryRunManifestRow,
} from "./discovery-run-completion";
import { lifecycle, parseRegistry, type Opportunity } from "./registry-model";
import type { RegistryConfig } from "./registry-config.server";
import type { RegistrySnapshot } from "./sheets-registry.server";
import { digestDeliveryPlanHeaders } from "./coordination-contract";

export type IntakeOutcomeRow = {
  discoveryRunId: string;
  requestId: string;
  status: string;
  outcome: string;
};

export type RecipientDeliveryState = {
  email: string;
  retryOpportunityIds: string[];
  sentOpportunityIds: string[];
};

export type DigestPlanSheetRow = {
  discoveryRunId: string;
  digestRunId: string;
  intakeComplete: boolean;
  ingestionState: IngestionRunState;
  suppressDelivery: boolean;
  suppressionReason: string;
  eligibleOpportunityIds: string[];
  recipientDelivery: RecipientDeliveryState[];
  updatedAt: string;
};

const terminalIntakeStatuses = new Set(["COMMITTED", "NOOP", "REJECTED", "FAILED"]);

export function intakeBatchComplete(rows: IntakeOutcomeRow[], discoveryRunId: string): boolean {
  const scoped = rows.filter((r) => r.discoveryRunId === discoveryRunId);
  if (!scoped.length) return false;
  return scoped.every((r) => terminalIntakeStatuses.has(r.status) && r.status !== "PENDING" && r.status !== "PROCESSING");
}

export function aggregateIngestionState(
  intakeRows: IntakeOutcomeRow[],
  discoveryRunId: string,
  discoveryCompleted: boolean,
  eligibleAfterIngestion: number,
): IngestionRunState {
  const scoped = intakeRows.filter((r) => r.discoveryRunId === discoveryRunId);
  const blocked = scoped.some((r) => r.status === "REJECTED" || r.outcome === "BLOCKED");
  const failed = scoped.some((r) => r.status === "FAILED");
  const committed = scoped.filter((r) => r.outcome === "COMMITTED").length;
  return classifyIngestionForDigest({
    discoveryCompleted,
    ingestionBlocked: blocked,
    ingestionFailed: failed,
    committedMutations: committed,
    eligibleAfterIngestion,
  });
}

export function buildDigestPlanSheetRow(input: {
  discoveryRunId: string;
  digestRunId: string;
  intakeRows: IntakeOutcomeRow[];
  snapshot: RegistrySnapshot;
  config: RegistryConfig;
  ledger: { digestRunId: string; opportunityId: string; recipientEmail: string; status: string }[];
  now: Date;
  discoveryCompleted?: boolean;
  manifest?: DiscoveryRunManifestRow | null;
}): DigestPlanSheetRow {
  const completion = evaluateDiscoveryRunCompletion(input.manifest ?? null, input.intakeRows, input.discoveryRunId);
  const intakeComplete =
    completion.readyForDigestEligibility &&
    completion.ingestionProcessingComplete &&
    intakeBatchComplete(input.intakeRows, input.discoveryRunId);
  const registry = parseRegistry({
    retrievedAt: input.now.toISOString(),
    ...input.snapshot,
    integrityIssues: [],
    writable: false,
    writerMode: input.config.writerMode,
  });
  const inserted=new Set(input.snapshot.activity.slice(1).filter(r=>r[3]===input.discoveryRunId && r[1]===1).map(r=>r[0]));
  const candidates=registry.opportunities.filter(o=>inserted.has(o.id));
  const activeEligible = candidates.filter((o) => {
    const bucket = lifecycle(o, input.now);
    return bucket === "Active" || bucket === "Verification";
  }).length;
  const discoveryCompleted = input.discoveryCompleted ?? completion.discoverySubmissionComplete;
  const ingestionState = aggregateIngestionState(
    input.intakeRows,
    input.discoveryRunId,
    discoveryCompleted && intakeComplete,
    activeEligible,
  );
  const plan = planDigestDelivery({
    now: input.now,
    opportunities: candidates,
    digestRunId: input.digestRunId,
    recipients: input.config.digestRecipients,
    ledger: input.ledger,
    ingestionState: intakeComplete ? ingestionState : "partial_discovery",
  });
  const suppressDelivery = !intakeComplete || !completion.readyForDigestEligibility || plan.suppress;
  const suppressionReason = !completion.readyForDigestEligibility
    ? completion.suppressionReason || "Digest suppressed: discovery submission incomplete"
    : !intakeComplete
      ? "Digest suppressed: intake processing incomplete"
      : plan.suppressionReason;
  const digestRecipients = input.config.digestRecipients ?? input.config.allowed;
  const recipientDelivery = digestRecipients.map((email) => {
    const scope = recipientRetryScope(input.digestRunId, email, input.ledger);
    return {
      email,
      sentOpportunityIds: scope.sent,
      retryOpportunityIds: scope.pending,
    };
  });
  return {
    discoveryRunId: input.discoveryRunId,
    digestRunId: input.digestRunId,
    intakeComplete,
    ingestionState: intakeComplete ? ingestionState : "partial_discovery",
    suppressDelivery,
    suppressionReason,
    eligibleOpportunityIds: plan.eligible.map((o: Opportunity) => o.id),
    recipientDelivery,
    updatedAt: input.now.toISOString(),
  };
}

export function digestPlanRowValues(row: DigestPlanSheetRow): string[] {
  return [
    row.discoveryRunId,
    row.digestRunId,
    row.intakeComplete ? "TRUE" : "FALSE",
    row.ingestionState,
    row.suppressDelivery ? "TRUE" : "FALSE",
    row.suppressionReason,
    row.eligibleOpportunityIds.join(","),
    JSON.stringify(row.recipientDelivery),
    row.updatedAt,
  ];
}

export function digestPlanHeadersRow(): string[] {
  return [...digestDeliveryPlanHeaders];
}
