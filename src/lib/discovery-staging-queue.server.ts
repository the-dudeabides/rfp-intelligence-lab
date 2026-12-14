import { CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID } from "./acceptance-infrastructure.server";
import { discoveryStagingQueueHeaders } from "./coordination-contract";
import {
  intakePayloadDigest,
  newIntakeId,
  parseDiscoveryIntake,
  type DiscoveryIntakePayload,
  type ParsedIntakeCommand,
} from "./discovery-intake";
import { transactionalQueueDiscoveryIntake } from "./discovery-intake-transaction.server";
import type { RegistryConfig } from "./registry-config.server";
import {
  machineAccessToken,
  readDiscoveryStagingQueue,
  updateRangeForSpreadsheet,
} from "./sheets-registry.server";

export type DiscoveryStagingPreflight = {
  ok: boolean;
  configured: boolean;
  isolatedFromCanonical: boolean;
  stagingWorkbookId: string;
  headerValid: boolean;
  pendingRowCount: number;
  reasons: string[];
};

export type DiscoveryStagingDrainMode = "simulate" | "commit";

export type DiscoveryStagingDrainResult = {
  ok: boolean;
  mode: DiscoveryStagingDrainMode;
  processed: number;
  queued: number;
  duplicate: number;
  quarantined: number;
  rejected: number;
  notes: string[];
};

const STAGING_COL_ACK = 12;
const STAGING_COL_ACK_AT = 13;
const STAGING_COL_QUARANTINE = 14;

function envFlag(env: unknown, key: string): boolean {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  const raw =
    typeof bindings[key] === "string"
      ? String(bindings[key]).trim()
      : typeof process !== "undefined"
        ? (process.env[key] || "").trim()
        : "";
  return raw === "true";
}

function rowAckStatus(row: unknown[]): string {
  return String(row[STAGING_COL_ACK - 1] ?? "").trim().toUpperCase();
}

function parseStagingPayload(
  row: unknown[],
): { ok: true; payload: DiscoveryIntakePayload; command: ParsedIntakeCommand } | { ok: false; reason: string } {
  const schemaVersion = Number(row[0]);
  if (schemaVersion !== 1) return { ok: false, reason: "unsupported_schema_version" };
  const payloadJson = String(row[7] ?? "");
  if (!payloadJson.trim()) return { ok: false, reason: "missing_payload_json" };
  let body: unknown;
  try {
    body = JSON.parse(payloadJson);
  } catch {
    return { ok: false, reason: "invalid_payload_json" };
  }
  const parsed = parseDiscoveryIntake(body);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  const rowDigest = String(row[4] ?? "");
  const computed = intakePayloadDigest(parsed.payload);
  if (rowDigest && rowDigest !== computed) {
    return { ok: false, reason: "payload_digest_mismatch" };
  }
  const discoveryRunId = String(row[2] ?? "");
  const requestId = String(row[3] ?? "");
  if (discoveryRunId !== parsed.payload.discoveryRunId || requestId !== parsed.payload.requestId) {
    return { ok: false, reason: "staging_identity_mismatch" };
  }
  return { ok: true, payload: parsed.payload, command: parsed.command };
}

export async function runDiscoveryStagingPreflight(
  config: RegistryConfig,
  env: unknown,
): Promise<DiscoveryStagingPreflight> {
  const reasons: string[] = [];
  const stagingWorkbookId = config.discoveryStagingSheet || "";
  const configured = /^[\w-]+$/.test(stagingWorkbookId);
  if (!configured) reasons.push("GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID missing or invalid");

  const isolatedFromCanonical =
    configured &&
    stagingWorkbookId !== config.sheet &&
    stagingWorkbookId !== CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID;
  if (configured && !isolatedFromCanonical) {
    reasons.push("Staging workbook must be isolated from the canonical registry");
  }

  let headerValid = false;
  let pendingRowCount = 0;
  if (configured && isolatedFromCanonical) {
    const token = await machineAccessToken(config);
    if (!token) {
      reasons.push("machine_token_unavailable");
    } else {
      const rows = await readDiscoveryStagingQueue(config, token);
      headerValid =
        rows.length > 0 &&
        rows[0]?.length === discoveryStagingQueueHeaders.length &&
        discoveryStagingQueueHeaders.every((h, i) => rows[0]?.[i] === h);
      if (!headerValid) reasons.push("discovery_staging_header_invalid");
      pendingRowCount = rows.slice(1).filter((r) => !rowAckStatus(r) || rowAckStatus(r) === "PENDING").length;
    }
  }

  return {
    ok: configured && isolatedFromCanonical && headerValid && reasons.length === 0,
    configured,
    isolatedFromCanonical,
    stagingWorkbookId,
    headerValid,
    pendingRowCount,
    reasons: [...new Set(reasons)],
  };
}

async function acknowledgeStagingRow(
  config: RegistryConfig,
  token: string,
  rowIndex1Based: number,
  ackStatus: string,
  quarantineReason: string,
  nowIso: string,
  mode: DiscoveryStagingDrainMode,
): Promise<void> {
  if (mode === "simulate") return;
  const range = `Discovery staging!L${rowIndex1Based}:N${rowIndex1Based}`;
  await updateRangeForSpreadsheet(config.discoveryStagingSheet, token, range, [
    [ackStatus, nowIso, quarantineReason],
  ]);
}

export async function drainDiscoveryStagingQueue(
  config: RegistryConfig,
  env: unknown,
  mode: DiscoveryStagingDrainMode = "simulate",
): Promise<DiscoveryStagingDrainResult> {
  const notes: string[] = [];
  const preflight = await runDiscoveryStagingPreflight(config, env);
  if (!preflight.ok) {
    return {
      ok: false,
      mode,
      processed: 0,
      queued: 0,
      duplicate: 0,
      quarantined: 0,
      rejected: 0,
      notes: preflight.reasons,
    };
  }

  if (!envFlag(env, "RFP_DISCOVERY_STAGING_DRAIN_ENABLED") && mode === "commit") {
    return {
      ok: false,
      mode,
      processed: 0,
      queued: 0,
      duplicate: 0,
      quarantined: 0,
      rejected: 0,
      notes: ["RFP_DISCOVERY_STAGING_DRAIN_ENABLED must be true for commit drain"],
    };
  }

  const token = await machineAccessToken(config);
  if (!token) {
    return {
      ok: false,
      mode,
      processed: 0,
      queued: 0,
      duplicate: 0,
      quarantined: 0,
      rejected: 0,
      notes: ["machine_token_unavailable"],
    };
  }

  const rows = await readDiscoveryStagingQueue(config, token);
  const seenStagingIds = new Set<string>();
  let processed = 0;
  let queued = 0;
  let duplicate = 0;
  let quarantined = 0;
  let rejected = 0;
  const nowIso = new Date().toISOString();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]!;
    const ack = rowAckStatus(row);
    if (ack && ack !== "PENDING") continue;

    const stagingRowId = String(row[1] ?? "");
    if (!stagingRowId) {
      rejected++;
      await acknowledgeStagingRow(config, token, i + 1, "QUARANTINED", "missing_staging_row_id", nowIso, mode);
      continue;
    }
    if (seenStagingIds.has(stagingRowId)) {
      rejected++;
      await acknowledgeStagingRow(config, token, i + 1, "QUARANTINED", "duplicate_staging_row_id", nowIso, mode);
      continue;
    }
    seenStagingIds.add(stagingRowId);

    const parsed = parseStagingPayload(row);
    if (!parsed.ok) {
      rejected++;
      await acknowledgeStagingRow(config, token, i + 1, "QUARANTINED", parsed.reason, nowIso, mode);
      continue;
    }

    processed++;
    const payload = parsed.payload;
    const intakeId = newIntakeId(payload.discoveryRunId, payload.requestId);
    const digest = intakePayloadDigest(payload);
    const canonicalPayloadJson = JSON.stringify({
      command: parsed.command,
      digest,
    });

    const outcome = await transactionalQueueDiscoveryIntake(
      config,
      env,
      intakeId,
      canonicalPayloadJson,
      digest,
      {
        discoveryRunId: payload.discoveryRunId,
        requestId: payload.requestId,
        submittedAt: payload.submittedAt,
        kind: payload.kind,
      },
      { allowIsolatedMemoryAuthority: envFlag(env, "RFP_WRITER_AUTHORITY_ALLOW_MEMORY") },
    );

    if (outcome.status === "queued") {
      queued++;
      await acknowledgeStagingRow(config, token, i + 1, "ACKED", "", nowIso, mode);
      continue;
    }
    if (outcome.status === "duplicate") {
      duplicate++;
      await acknowledgeStagingRow(config, token, i + 1, "DUPLICATE", "", nowIso, mode);
      continue;
    }
    if (outcome.status === "quarantined" || outcome.status === "uncertain") {
      quarantined++;
      const reason = "status" in outcome && outcome.status === "uncertain" ? outcome.reason : "quarantined";
      await acknowledgeStagingRow(config, token, i + 1, "QUARANTINED", reason, nowIso, mode);
      continue;
    }
    rejected++;
    let rejectReason = "rejected";
    if (outcome.status === "blocked" || outcome.status === "unavailable" || outcome.status === "conflict") {
      rejectReason = outcome.reason || outcome.status;
    }
    await acknowledgeStagingRow(config, token, i + 1, "REJECTED", rejectReason, nowIso, mode);
    notes.push(`${stagingRowId}:${rejectReason}`);
  }

  return {
    ok: true,
    mode,
    processed,
    queued,
    duplicate,
    quarantined,
    rejected,
    notes,
  };
}