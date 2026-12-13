import type { IntakeOutcomeRow } from "./digest-plan-sheets.server";

export type DiscoveryRunManifestRow = {
  discoveryRunId: string;
  expectedSubmissionCount: number;
  manifestRequestIds: string[];
  submissionComplete: boolean;
  submissionCompletedAt: string;
  zeroEligibleDeclared: boolean;
  notes: string;
  updatedAt: string;
};

const terminalIntakeStatuses = new Set(["COMMITTED", "NOOP", "REJECTED", "FAILED"]);

export function parseManifestRequestIds(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
    } catch {
      return [];
    }
  }
  return trimmed
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

export function parseDiscoveryRunManifestRow(row: unknown[]): DiscoveryRunManifestRow | null {
  const discoveryRunId = String(row[0] ?? "");
  if (!discoveryRunId) return null;
  const manifestRequestIds = parseManifestRequestIds(String(row[2] ?? ""));
  const expected = Number(row[1]);
  return {
    discoveryRunId,
    expectedSubmissionCount: Number.isFinite(expected) && expected >= 0 ? expected : manifestRequestIds.length,
    manifestRequestIds,
    submissionComplete: String(row[3] ?? "").toUpperCase() === "TRUE",
    submissionCompletedAt: String(row[4] ?? ""),
    zeroEligibleDeclared: String(row[5] ?? "").toUpperCase() === "TRUE",
    notes: String(row[6] ?? ""),
    updatedAt: String(row[7] ?? ""),
  };
}

export type DiscoveryRunCompletionState = {
  manifestPresent: boolean;
  submissionCompleteMarked: boolean;
  expectedSubmissionCount: number;
  receivedSubmissionCount: number;
  missingRequestIds: string[];
  unknownRequestIds: string[];
  lateSubmissionsDetected: boolean;
  ingestionProcessingComplete: boolean;
  discoverySubmissionComplete: boolean;
  readyForDigestEligibility: boolean;
  suppressionReason: string;
};

export function intakeRowsForRun(rows: IntakeOutcomeRow[], discoveryRunId: string): IntakeOutcomeRow[] {
  return rows.filter((r) => r.discoveryRunId === discoveryRunId);
}

export function evaluateDiscoveryRunCompletion(
  manifest: DiscoveryRunManifestRow | null,
  intakeRows: IntakeOutcomeRow[],
  discoveryRunId: string,
): DiscoveryRunCompletionState {
  const scoped = intakeRowsForRun(intakeRows, discoveryRunId);
  if (!manifest) {
    return {
      manifestPresent: false,
      submissionCompleteMarked: false,
      expectedSubmissionCount: 0,
      receivedSubmissionCount: scoped.length,
      missingRequestIds: [],
      unknownRequestIds: scoped.map((r) => r.requestId),
      lateSubmissionsDetected: scoped.length > 0,
      ingestionProcessingComplete: false,
      discoverySubmissionComplete: false,
      readyForDigestEligibility: false,
      suppressionReason: "Discovery run manifest missing; digest eligibility blocked",
    };
  }

  const manifestSet = new Set(manifest.manifestRequestIds);
  const receivedIds = scoped.map((r) => r.requestId);
  const receivedSet = new Set(receivedIds);
  const missingRequestIds = manifest.manifestRequestIds.filter((id) => !receivedSet.has(id));
  const unknownRequestIds = receivedIds.filter((id) => !manifestSet.has(id));
  const lateSubmissionsDetected =
    manifest.submissionComplete && unknownRequestIds.length > 0;

  const ingestionProcessingComplete =
    manifest.manifestRequestIds.length > 0 &&
    missingRequestIds.length === 0 &&
    manifest.manifestRequestIds.every((id) => {
      const row = scoped.find((r) => r.requestId === id);
      return row ? terminalIntakeStatuses.has(row.status) : false;
    });

  const countMatches =
    manifest.expectedSubmissionCount === manifest.manifestRequestIds.length ||
    manifest.expectedSubmissionCount === scoped.length;

  const discoverySubmissionComplete =
    manifest.submissionComplete &&
    !lateSubmissionsDetected &&
    missingRequestIds.length === 0 &&
    countMatches;

  let suppressionReason = "";
  if (!manifest.submissionComplete) {
    suppressionReason = "Discovery submission in progress (completion marker FALSE)";
  } else if (lateSubmissionsDetected) {
    suppressionReason = "Late discovery submissions detected after completion marker";
  } else if (missingRequestIds.length) {
    suppressionReason = `Incomplete submission manifest: missing ${missingRequestIds.join(", ")}`;
  } else if (!ingestionProcessingComplete) {
    suppressionReason = "Ingestion processing incomplete for manifest request IDs";
  }

  return {
    manifestPresent: true,
    submissionCompleteMarked: manifest.submissionComplete,
    expectedSubmissionCount: manifest.expectedSubmissionCount,
    receivedSubmissionCount: scoped.length,
    missingRequestIds,
    unknownRequestIds,
    lateSubmissionsDetected,
    ingestionProcessingComplete,
    discoverySubmissionComplete,
    readyForDigestEligibility: discoverySubmissionComplete && ingestionProcessingComplete,
    suppressionReason,
  };
}