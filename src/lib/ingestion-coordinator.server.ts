import { ingest, type AtomicStore, type Request as IngestRequest, type State } from "./guarded-ingestion";
import { registryIntegrity } from "./registry-integrity";
import { planInsert, planRevision, planZeroRun, type InsertBundle, type RevisionBundle } from "./ingestion-planner";
import type { ParsedIntakeCommand } from "./discovery-intake";
import type { RegistryConfig } from "./registry-config.server";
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
  type RegistrySnapshot,
} from "./sheets-registry.server";

export type CoordinatorOutcome = {
  processed: number;
  committed: number;
  noop: number;
  rejected: number;
  blocked: boolean;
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

export async function runIngestionCoordinator(config: RegistryConfig, clock = () => Date.now()): Promise<CoordinatorOutcome> {
  const notes: string[] = [];
  const token = await machineAccessToken(config);
  if (!token) return { processed: 0, committed: 0, noop: 0, rejected: 0, blocked: true, notes: ["Machine registry credentials unavailable"] };

  const snapshot = await readRegistrySnapshot(config, token);
  if (!snapshot || registryIntegrity(snapshot).length) {
    return { processed: 0, committed: 0, noop: 0, rejected: 0, blocked: true, notes: ["Registry snapshot unavailable or integrity failed"] };
  }

  const prior = await readWriterCoordination(config, token);
  const now = clock();
  const leaseMs = now + 15 * 60_000;
  const nextFence = (prior?.fence ?? 0) + 1;
  const lease = {
    mode: "intelligence",
    owner: "coordinator",
    windowId: "scheduled",
    fence: nextFence,
    expiresAtMs: leaseMs,
    updatedAt: new Date(now).toISOString(),
    notes: "Automated ingestion lease",
  };
  if (!(await writeWriterCoordination(config, token, lease))) {
    return { processed: 0, committed: 0, noop: 0, rejected: 0, blocked: true, notes: ["Unable to acquire writer lease"] };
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

  const { store, state } = memoryStore(snapshot);
  const principal = { subject: "coordinator", scope: ["registry:ingest"] };

  for (const item of pending) {
    processed++;
    const intakeId = String(item.row[0] ?? "");
    const requestId = String(item.row[2] ?? "");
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
      continue;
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
      continue;
    }
    if (outcome.status === "NOOP") {
      noop++;
      continue;
    }

    if (cmd.kind === "revision" && "replacement" in prePlan && prePlan.replacement) {
      if (!(await applyReplacement(config, token, prePlan.replacement.id, prePlan.replacement.row, state.snapshot))) {
        rejected++;
        notes.push(`${intakeId}: opportunity replacement failed`);
        continue;
      }
    }
    if (!(await applyAppends(config, token, prePlan.appends))) {
      rejected++;
      notes.push(`${intakeId}: registry append failed`);
      continue;
    }
    committed++;
    const refreshed = await readRegistrySnapshot(config, token);
    if (refreshed) state.snapshot = refreshed;
  }

  await writeWriterCoordination(config, token, {
    mode: "paused",
    owner: "",
    windowId: "",
    fence: lease.fence,
    expiresAtMs: 0,
    updatedAt: new Date(clock()).toISOString(),
    notes: "Lease released",
  });

  return { processed, committed, noop, rejected, blocked: false, notes };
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