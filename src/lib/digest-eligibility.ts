import { lifecycle, type Opportunity } from "./registry-model";

export type IngestionRunState = "success" | "zero_eligible" | "blocked" | "failed" | "partial_discovery";

export type DigestDeliveryRow = {
  digestRunId: string;
  opportunityId: string;
  recipientEmail: string;
  status: string;
};

export type DigestPlan = {
  suppress: boolean;
  suppressionReason: string;
  eligible: Opportunity[];
  ingestionState: IngestionRunState;
};

const normEmail = (v: string) => v.trim().toLowerCase();

export function classifyIngestionForDigest(input: {
  discoveryCompleted: boolean;
  ingestionBlocked: boolean;
  ingestionFailed: boolean;
  committedMutations: number;
  eligibleAfterIngestion: number;
}): IngestionRunState {
  if (input.ingestionFailed) return "failed";
  if (!input.discoveryCompleted) return "partial_discovery";
  if (input.ingestionBlocked) return "blocked";
  if (input.committedMutations === 0 && input.eligibleAfterIngestion === 0) return "zero_eligible";
  return "success";
}

export function planDigestDelivery(input: {
  now: Date;
  opportunities: Opportunity[];
  digestRunId: string;
  recipients: string[];
  ledger: DigestDeliveryRow[];
  ingestionState: IngestionRunState;
  includeArchived?: boolean;
}): DigestPlan {
  if (input.ingestionState === "blocked" || input.ingestionState === "failed" || input.ingestionState === "partial_discovery") {
    return {
      suppress: true,
      suppressionReason: `Digest suppressed: ingestion state ${input.ingestionState}`,
      eligible: [],
      ingestionState: input.ingestionState,
    };
  }
  const active = input.opportunities.filter((o) => {
    const bucket = lifecycle(o, input.now);
    return input.includeArchived ? true : bucket === "Active" || bucket === "Verification";
  });
  const sent = new Set(
    input.ledger
      .filter((r) => r.digestRunId === input.digestRunId && r.status === "SENT")
      .map((r) => `${normEmail(r.recipientEmail)}:${r.opportunityId}`),
  );
  const eligible = active.filter((o) => input.recipients.some((email) => !sent.has(`${normEmail(email)}:${o.id}`)));
  const uniqueEligible = [...new Map(eligible.map((o) => [o.id, o])).values()];
  if (uniqueEligible.length === 0) {
    const reason =
      input.ingestionState === "zero_eligible"
        ? "Digest suppressed: successful run with zero eligible opportunities"
        : "Digest suppressed: no undelivered eligible opportunities";
    return { suppress: true, suppressionReason: reason, eligible: [], ingestionState: input.ingestionState };
  }
  return {
    suppress: false,
    suppressionReason: "",
    eligible: uniqueEligible,
    ingestionState: input.ingestionState,
  };
}

export function recipientRetryScope(
  digestRunId: string,
  recipientEmail: string,
  ledger: DigestDeliveryRow[],
): { sent: string[]; pending: string[] } {
  const email = normEmail(recipientEmail);
  const sent = ledger
    .filter((r) => r.digestRunId === digestRunId && normEmail(r.recipientEmail) === email && r.status === "SENT")
    .map((r) => r.opportunityId);
  const failed = ledger
    .filter((r) => r.digestRunId === digestRunId && normEmail(r.recipientEmail) === email && r.status === "FAILED")
    .map((r) => r.opportunityId);
  return { sent: [...new Set(sent)], pending: [...new Set(failed)] };
}