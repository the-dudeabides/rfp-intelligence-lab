import { ingest, type AtomicStore, type Request as IngestRequest, type State } from "./guarded-ingestion";
import { registryIntegrity } from "./registry-integrity";
import { planInsert, planRevision, planZeroRun, type InsertBundle, type RevisionBundle } from "./ingestion-planner";
import type { ParsedIntakeCommand } from "./discovery-intake";
import type { RegistryConfig } from "./registry-config.server";
import {
  buildDigestPlanSheetRow,
  digestPlanRowValues,
  type IntakeOutcomeRow,
} from "./digest-plan-sheets.server";
import {
  proposeLeaseAcquisition,
  releasedLease,
  verifyLeaseOwnership,
} from "./writer-lease.server";
import {
  applyAppends,
  applyReplacement,
  machineAccessToken,
  readIntakeQueue,
  readMutationReceipts,
  readRegistrySnapshot,
  readWriterCoordination,
  writeWriterCoordination,
  appendMutationReceipt,
  appendRows,
  readDigestLedger,
  tryAcquireWriterLease,
  updateIntakeStatusRow,
  upsertDigestDeliveryPlanRow,
  type RegistrySnapshot,
} from "./sheets-registry.server";

export type CoordinatorOutcome = {
  processed: number;
  committed: number;
  noop: number;
  rejected: number;
  blocked: boolean;
  leaseFence: number | null;
  notes: string[];
};

function memoryStore(snapshot: RegistrySnapshot): { store: AtomicStore; state: State } {
  const state: State = {
    snapshot: structuredClone(snapshot),
    mode: "intelligence",
    owner: "coordinator",
    windowId: "scheduled",
    fence: 1,
    expiresAt: Number.MAX_SAFE_INTEGER,
    receipts: new Map(),
  };
  const store: AtomicStore = {
    async transaction<T>(fn: (s: State) => T): Promise<T> {
      const copy = structuredClone(state);
      copy.receipts = new Map(state.receipts);
      const result = fn(copy);
      state.snapshot = copy.snapshot;
      state.receipts = copy.receipts;
      return result;
    },
  };
  return { store, state };
}

function commandToIngest(command: ParsedIntakeCommand): IngestRequest["command"] {
  if (command.kind === "insert") return { kind: "insert", bundle: command.bundle };
  if (command.kind === "revision") return { kind: "revision", bundle: command.bundle };
  return { kind: "zero", row: command.row };
}

export function findReceiptInRows(rows: unknown[][], principal: string, requestId: string) {
  return rows.slice(1).find((r) => r[0] === principal && r[1] === requestId) ?? null;
}

export async function lookupMutationReceipt(config: RegistryConfig, principal: string, requestId: string) {
  const token = await machineAccessToken(config);
  if (!token) return null;
  const rows = await readMutationReceipts(config, token);
  const row = findReceiptInRows(rows, principal, requestId);
  if (!row) return null;
  return { status: String(row[3] ?? ""), reason: String(row[4] ?? ""), recordedAt: String(row[5] ?? "") };
}

function intakeRowsFromSheet(rows: unknown[][]): IntakeOutcomeRow[] {
  return rows.slice(1).map((r) => ({
    discoveryRunId: String(r[1] ?? ""),
    requestId: String(r[2] ?? ""),
    status: String(r[6] ?? ""),
    outcome: String(r[7] ?? ""),
  }));
}

async function syncDigestPlansForRuns(
  config: RegistryConfig,
  token: string,
  discoveryRunIds: string[],
  snapshot: RegistrySnapshot,
  intakeRows: unknown[][],
  clock: () => number,
) {
  if (!discoveryRunIds.length) return;
  const ledgerRows = await readDigestLedger(config, token);
  const ledger = ledgerRows.slice(1).map((r) => ({
    digestRunId: String(r[0] ?? ""),
    opportunityId: String(r[1] ?? ""),
    recipientEmail: String(r[2] ?? ""),
    status: String(r[3] ?? ""),
  }));
  const outcomes = intakeRowsFromSheet(intakeRows);
  const now = new Date(clock());
  for (const discoveryRunId of discoveryRunIds) {
    const planRow = buildDigestPlanSheetRow({
      discoveryRunId,
      digestRunId: discoveryRunId,
      intakeRows: outcomes,
      snapshot,
      config,
      ledger,
      now,
    });
    await upsertDigestDeliveryPlanRow(config, token, discoveryRunId, digestPlanRowValues(planRow));
  }
}

export async function runIngestionCoordinator(config: RegistryConfig, clock = () => Date.now()): Promise<CoordinatorOutcome> {
  const notes: string[] = [];
  const token = await machineAccessToken(config);
  if (!token) return { processed: 0, committed: 0, noop: 0, rejected: 0, blocked: true, leaseFence: null, notes: ["Machine registry credentials unavailable"] };

  const snapshot = await readRegistrySnapshot(config, token);
  if (!snapshot || registryIntegrity(snapshot).length) {
    return { processed: 0, committed: 0, noop: 0, rejected: 0, blocked: true, leaseFence: null, notes: ["Registry snapshot unavailable or integrity failed"] };
  }

  const now = clock();
  const prior = await readWriterCoordination(config, token);
  const lease = proposeLeaseAcquisition(prior, { mode: "intelligence", owner: "coordinator", windowId: "scheduled", notes: "Automated ingestion lease" }, now);
  if (!lease) {
    return { processed: 0, committed: 0, noop: 0, rejected: 0, blocked: true, leaseFence: prior?.fence ?? null, notes: ["Writer lease held by another owner"] };
  }
  if (!(await tryAcquireWriterLease(config, token, lease, prior?.fence ?? 0))) {
    return { processed: 0, committed: 0, noop: 0, rejected: 0, blocked: true, leaseFence: prior?.fence ?? null, notes: ["Unable to acquire writer lease (verification failed)"] };
  }

  const intakeRows = await readIntakeQueue(config, token);
  const pending = intakeRows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row[6] === "PENDING")
    .slice(0, 20);

  let processed = 0;
  let committed = 0;
  let noop = 0;
  let rejected = 0;
  const touchedDiscoveryRuns = new Set<string>();

  const { store, state } = memoryStore(snapshot);
  state.mode = "intelligence";
  state.owner = lease.owner;
  state.windowId = lease.windowId;
  state.fence = lease.fence;
  state.expiresAt = lease.expiresAtMs;
  const principal = { subject: "coordinator", scope: ["registry:ingest"] };

  for (const item of pending) {
    processed++;
    const sheetRow = item.index + 1;
    const intakeId = String(item.row[0] ?? "");
    const discoveryRunId = String(item.row[1] ?? "");
    const requestId = String(item.row[2] ?? "");
    touchedDiscoveryRuns.add(discoveryRunId);
    await updateIntakeStatusRow(config, token, sheetRow, {
      status: "PROCESSING",
      outcome: "",
      principal: "coordinator",
      processedAt: new Date(clock()).toISOString(),
      rejectionReason: "",
    });

    let payload: ParsedIntakeCommand | null = null;
    try {
      const body = JSON.parse(String(item.row[5] ?? "{}")) as { command?: ParsedIntakeCommand };
      payload = body.command ?? null;
    } catch {
      payload = null;
    }
    if (!payload || !requestId) {
      rejected++;
      notes.push(`Rejected intake ${intakeId}: invalid payload`);
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: "REJECTED",
        outcome: "BLOCKED",
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: "Invalid payload",
      });
      continue;
    }

    const currentLease = await readWriterCoordination(config, token);
    if (!verifyLeaseOwnership(currentLease, lease, clock())) {
      rejected++;
      notes.push(`${intakeId}: lease lost before mutation`);
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: "FAILED",
        outcome: "UNKNOWN",
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: "Writer lease unavailable at mutation boundary",
      });
      break;
    }

    const ingestRequest: IngestRequest = {
      requestId,
      windowId: lease.windowId,
      fence: lease.fence,
      command: commandToIngest(payload),
    };
    const existing = findReceiptInRows(await readMutationReceipts(config, token), principal.subject, requestId);
    if (existing) {
      noop++;
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: "NOOP",
        outcome: String(existing[3] ?? "NOOP"),
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: String(existing[4] ?? ""),
      });
      continue;
    }

    const cmd = ingestRequest.command;
    const prePlan =
      cmd.kind === "insert"
        ? planInsert(state.snapshot, cmd.bundle as InsertBundle)
        : cmd.kind === "revision"
          ? planRevision(state.snapshot, cmd.bundle as RevisionBundle)
          : planZeroRun(state.snapshot, cmd.row);
    if (prePlan.status === "BLOCKED") {
      rejected++;
      notes.push(`${intakeId}: ${prePlan.reason}`);
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: "REJECTED",
        outcome: "BLOCKED",
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: prePlan.reason,
      });
      continue;
    }

    const outcome = await ingest(store, principal, ingestRequest, clock);
    await appendMutationReceipt(config, token, [
      principal.subject,
      requestId,
      JSON.stringify(ingestRequest.command),
      outcome.status,
      outcome.reason,
      new Date(clock()).toISOString(),
    ]);

    if (outcome.status === "BLOCKED" || outcome.status === "UNKNOWN") {
      rejected++;
      notes.push(`${intakeId}: ${outcome.reason}`);
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: outcome.status === "UNKNOWN" ? "FAILED" : "REJECTED",
        outcome: outcome.status,
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: outcome.reason,
      });
      continue;
    }
    if (outcome.status === "NOOP") {
      noop++;
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: "NOOP",
        outcome: "NOOP",
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: outcome.reason,
      });
      continue;
    }

    if (!verifyLeaseOwnership(await readWriterCoordination(config, token), lease, clock())) {
      rejected++;
      notes.push(`${intakeId}: lease lost before Sheets commit`);
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: "FAILED",
        outcome: "UNKNOWN",
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: "Lease expired before canonical write",
      });
      break;
    }

    if (cmd.kind === "revision" && "replacement" in prePlan && prePlan.replacement) {
      if (!(await applyReplacement(config, token, prePlan.replacement.id, prePlan.replacement.row, state.snapshot))) {
        rejected++;
        notes.push(`${intakeId}: opportunity replacement failed`);
        await updateIntakeStatusRow(config, token, sheetRow, {
          status: "FAILED",
          outcome: "UNKNOWN",
          principal: "coordinator",
          processedAt: new Date(clock()).toISOString(),
          rejectionReason: "Opportunity replacement failed",
        });
        continue;
      }
    }
    if (!(await applyAppends(config, token, prePlan.appends))) {
      rejected++;
      notes.push(`${intakeId}: registry append failed`);
      await updateIntakeStatusRow(config, token, sheetRow, {
        status: "FAILED",
        outcome: "UNKNOWN",
        principal: "coordinator",
        processedAt: new Date(clock()).toISOString(),
        rejectionReason: "Registry append failed",
      });
      continue;
    }
    committed++;
    await updateIntakeStatusRow(config, token, sheetRow, {
      status: "COMMITTED",
      outcome: "COMMITTED",
      principal: "coordinator",
      processedAt: new Date(clock()).toISOString(),
      rejectionReason: "",
    });
    const refreshed = await readRegistrySnapshot(config, token);
    if (refreshed) state.snapshot = refreshed;
  }

  const latestSnapshot = (await readRegistrySnapshot(config, token)) ?? snapshot;
  const latestIntake = await readIntakeQueue(config, token);
  await syncDigestPlansForRuns(config, token, [...touchedDiscoveryRuns], latestSnapshot, latestIntake, clock);

  await writeWriterCoordination(config, token, releasedLease(lease.fence, clock()));

  return { processed, committed, noop, rejected, blocked: false, leaseFence: lease.fence, notes };
}

export async function queueDiscoveryIntake(
  config: RegistryConfig,
  intakeId: string,
  payloadJson: string,
  meta: { discoveryRunId: string; requestId: string; submittedAt: string; kind: string },
): Promise<boolean> {
  const token = await machineAccessToken(config);
  if (!token) return false;
  return appendRows(config, token, "Discovery intake!A:K", [
    [
      intakeId,
      meta.discoveryRunId,
      meta.requestId,
      meta.submittedAt,
      meta.kind,
      payloadJson,
      "PENDING",
      "",
      "discovery",
      "",
      "",
    ],
  ]);
}