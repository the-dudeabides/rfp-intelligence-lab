import {
  createDiscoveryIntakeAuthorityStore,
  type DiscoveryIntakeAuthorityStore,
  type DiscoveryIntakeLifecycleStatus,
} from "./discovery-intake-authority.server";
import { envVarPresence, type RegistryConfig } from "./registry-config.server";
import {
  parseWriterAuthorityMode,
  writerAuthorityConfigFromEnv,
} from "./writer-authority.server";
import {
  appendRows,
  machineAccessToken,
  readIntakeQueue,
} from "./sheets-registry.server";

export type DiscoveryIntakePreflightOptions = {
  allowIsolatedMemoryAuthority?: boolean;
};

export type DiscoveryIntakePreflightResult =
  | {
      ok: true;
      authority: DiscoveryIntakeAuthorityStore;
      authorityMode: "supabase" | "memory";
      administrativePause: boolean;
    }
  | { ok: false; reasons: string[] };

async function readinessAdministrativePause(env: unknown): Promise<{
  ok: boolean;
  pause: boolean;
  reason: string | null;
}> {
  const config = writerAuthorityConfigFromEnv(env);
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    return { ok: false, pause: false, reason: "supabase_credentials_unavailable" };
  }
  const url = config.supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/rfp_writer_authority_readiness";
  const readiness = await fetch(url, {
    method: "POST",
    headers: {
      apikey: config.supabaseServiceKey,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  if (!readiness.ok) {
    return { ok: false, pause: false, reason: `writer_readiness_rpc_http_${readiness.status}` };
  }
  const data = (await readiness.json()) as { ok?: boolean; administrative_pause?: boolean; reason?: string };
  return {
    ok: data?.ok === true,
    pause: data?.administrative_pause === true,
    reason: data?.reason || null,
  };
}

/** Fail-closed gate for discovery HTTP intake transactional claims (no coordinator writeback required). */
export async function runDiscoveryIntakePreflight(
  env: unknown,
  options: DiscoveryIntakePreflightOptions = {},
): Promise<DiscoveryIntakePreflightResult> {
  const reasons: string[] = [];
  const authorityMode = parseWriterAuthorityMode(env);
  if (!authorityMode) {
    reasons.push("RFP_WRITER_AUTHORITY_MODE missing or invalid");
  }
  const authorityConfig = writerAuthorityConfigFromEnv(env);
  if (authorityMode === "supabase") {
    if (!authorityConfig.supabaseUrl) reasons.push("RFP_SUPABASE_URL missing");
    if (!authorityConfig.supabaseServiceKey) reasons.push("RFP_SUPABASE_SERVICE_ROLE_KEY missing");
  }
  if (authorityMode === "memory" && !options.allowIsolatedMemoryAuthority) {
    reasons.push("Hosted memory intake authority denied");
  }
  if (
    authorityMode === "memory" &&
    !options.allowIsolatedMemoryAuthority &&
    envVarPresence(env, "RFP_WRITER_AUTHORITY_MODE").source === "binding"
  ) {
    reasons.push("Memory writer authority cannot be selected from hosted execution bindings");
  }

  let administrativePause = false;
  if (authorityMode === "supabase" && authorityConfig.supabaseUrl && authorityConfig.supabaseServiceKey) {
    const readiness = await readinessAdministrativePause(env);
    if (!readiness.ok) reasons.push(readiness.reason || "writer_readiness_failed");
    administrativePause = readiness.pause;
    if (readiness.pause) reasons.push("Administrative pause active");
  } else if (authorityMode !== "memory") {
    reasons.push("Operational Supabase intake authority required");
  }

  if (reasons.length) return { ok: false, reasons: [...new Set(reasons)] };

  const resolvedMode = authorityMode as "supabase" | "memory";
  return {
    ok: true,
    authority: createDiscoveryIntakeAuthorityStore(env, resolvedMode),
    authorityMode: resolvedMode,
    administrativePause,
  };
}

export type TransactionalQueueDiscoveryIntakeResult =
  | { status: "queued" }
  | { status: "duplicate"; queueStatus: string }
  | { status: "conflict"; reason: string }
  | { status: "unavailable"; reason: string }
  | { status: "blocked"; reason: string }
  | { status: "uncertain"; intakeId: string; reason: string }
  | { status: "quarantined"; intakeId: string };

type SheetsReconcileResult =
  | { kind: "absent" }
  | { kind: "match"; queueStatus: string }
  | { kind: "identity_mismatch"; reason: string }
  | { kind: "digest_mismatch"; reason: string }
  | { kind: "duplicate_rows"; reason: string };

/** Exported for regression tests — exact structural digest match only (no substring fallback). */
export function payloadDigestFromRow(payloadJson: string, expectedDigest: string): boolean {
  if (!payloadJson.trim() || !expectedDigest.trim()) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const record = parsed as { digest?: unknown; command?: unknown };
  if (typeof record.digest !== "string" || record.digest !== expectedDigest) return false;
  return typeof record.command === "object" && record.command !== null && !Array.isArray(record.command);
}

export function newDiscoveryIntakeWorkerOwner(channel = "discovery-http-intake"): string {
  const nonce =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return `${channel}:${nonce}`;
}

export type SimulatedDiscoveryIntakeClassification =
  | { outcome: "WOULD_QUEUE" }
  | { outcome: "WOULD_DUPLICATE"; queueStatus: string }
  | { outcome: "WOULD_QUARANTINE"; reason: string }
  | { outcome: "BLOCKED"; reason: string };

/**
 * Read-only intake classification for staging simulate drain — no claims, append, or Gmail.
 */
export async function classifyDiscoveryIntakeForStagingSimulation(
  config: RegistryConfig,
  env: unknown,
  intakeId: string,
  digest: string,
  meta: { discoveryRunId: string; requestId: string },
  options: DiscoveryIntakePreflightOptions = {},
): Promise<SimulatedDiscoveryIntakeClassification> {
  const preflight = await runDiscoveryIntakePreflight(env, options);
  if (!preflight.ok) {
    return { outcome: "BLOCKED", reason: preflight.reasons.join("; ") };
  }
  if (preflight.administrativePause) {
    return { outcome: "BLOCKED", reason: "Administrative pause active" };
  }

  const token = await machineAccessToken(config);
  if (!token) {
    return { outcome: "BLOCKED", reason: "machine_token_unavailable" };
  }

  const rows = await readIntakeQueue(config, token);
  const reconcile = sheetsReconcileStatus(rows, intakeId, meta, digest);
  if (reconcile.kind === "match") {
    return { outcome: "WOULD_DUPLICATE", queueStatus: reconcile.queueStatus };
  }
  if (reconcile.kind === "absent") {
    return { outcome: "WOULD_QUEUE" };
  }
  return { outcome: "WOULD_QUARANTINE", reason: reconcile.reason };
}

function sheetsReconcileStatus(
  rows: unknown[][],
  intakeId: string,
  meta: { discoveryRunId: string; requestId: string },
  digest: string,
): SheetsReconcileResult {
  if (!rows.length || rows.slice(1).some(r=>r[2]===meta.requestId && r[0]!==intakeId)) return {kind:"identity_mismatch",reason:"header_or_global_request_conflict"};
  const matches = rows.slice(1).filter((r) => String(r[0] ?? "") === intakeId);
  if (!matches.length) return { kind: "absent" };
  if (matches.length > 1) {
    return { kind: "duplicate_rows", reason: "duplicate_intake_rows_in_sheets" };
  }
  const row = matches[0]!;
  const discoveryRunId = String(row[1] ?? "");
  const requestId = String(row[2] ?? "");
  if (discoveryRunId !== meta.discoveryRunId || requestId !== meta.requestId) {
    return { kind: "identity_mismatch", reason: "intake_row_identity_mismatch" };
  }
  const payloadJson = String(row[5] ?? "");
  if (!payloadDigestFromRow(payloadJson, digest)) {
    return { kind: "digest_mismatch", reason: "intake_row_payload_digest_mismatch" };
  }
  return { kind: "match", queueStatus: String(row[6] ?? "PENDING") };
}

type FinalizeSheetsOutcome = "completed" | "blocked" | "uncertain";

async function finalizeSheetsQueued(
  authority: DiscoveryIntakeAuthorityStore,
  intakeId: string,
  fence: number,
  fromStatus: DiscoveryIntakeLifecycleStatus,
  queueStatus: string,
  now: number,
): Promise<FinalizeSheetsOutcome> {
  if (fromStatus === "CLAIMED") {
    const queued = await authority.transition({
      intakeId,
      fence,
      fromStatus,
      toStatus: "SHEETS_QUEUED",
      queueStatus,
      now,
    });
    if (!queued.ok) return "blocked";
  }
  const completed = await authority.transition({
    intakeId,
    fence,
    fromStatus: "SHEETS_QUEUED",
    toStatus: "COMPLETED",
    queueStatus,
    now,
  });
  if (!completed.ok) return "uncertain";
  return "completed";
}

/**
 * Authoritative intake claim in Supabase precedes optional Sheets projection.
 * Supabase and Sheets are not atomically coupled.
 */
export async function transactionalQueueDiscoveryIntake(
  config: RegistryConfig,
  env: unknown,
  intakeId: string,
  payloadJson: string,
  digest: string,
  meta: { discoveryRunId: string; requestId: string; submittedAt: string; kind: string },
  options: DiscoveryIntakePreflightOptions = {},
): Promise<TransactionalQueueDiscoveryIntakeResult> {
  const preflight = await runDiscoveryIntakePreflight(env, options);
  if (!preflight.ok) {
    return { status: "unavailable", reason: preflight.reasons.join("; ") };
  }

  const now = Date.now();
  const workerOwner = newDiscoveryIntakeWorkerOwner();
  const claim = await preflight.authority.claim({
    discoveryRunId: meta.discoveryRunId,
    requestId: meta.requestId,
    payloadDigest: digest,
    workerOwner,
    now,
  });

  if (!claim.ok) {
    if (claim.conflict) return { status: "conflict", reason: claim.reason };
    if (claim.alreadyCompleted) {
      return { status: "duplicate", queueStatus: claim.queueStatus || "PENDING" };
    }
    if (claim.quarantined && claim.intakeId) {
      return { status: "uncertain", intakeId: claim.intakeId, reason: claim.reason };
    }
    if (claim.inFlight) {
      return { status: "blocked", reason: claim.reason || "in_flight_execution_holder" };
    }
    return { status: "unavailable", reason: claim.reason };
  }

  const token = await machineAccessToken(config);
  if (!token) {
    await preflight.authority.transition({
      intakeId: claim.intakeId,
      fence: claim.fence,
      fromStatus: claim.status,
      toStatus: "QUARANTINED",
      detail: "machine_token_unavailable",
      now,
    });
    return { status: "quarantined", intakeId: claim.intakeId };
  }

  const rows = await readIntakeQueue(config, token);
  const reconcile = sheetsReconcileStatus(rows, intakeId, meta, digest);
  if (reconcile.kind === "duplicate_rows" || reconcile.kind === "digest_mismatch" || reconcile.kind === "identity_mismatch") {
    await preflight.authority.transition({
      intakeId: claim.intakeId,
      fence: claim.fence,
      fromStatus: claim.status,
      toStatus: "QUARANTINED",
      detail: reconcile.reason,
      now,
    });
    return { status: "quarantined", intakeId: claim.intakeId };
  }
  if (reconcile.kind === "match") {
    const outcome = await finalizeSheetsQueued(
      preflight.authority,
      claim.intakeId,
      claim.fence,
      claim.status,
      reconcile.queueStatus,
      now,
    );
    if (outcome === "completed") return { status: "duplicate", queueStatus: reconcile.queueStatus };
    if (outcome === "blocked") return { status: "blocked", reason: "authority_transition_blocked" };
    return { status: "uncertain", intakeId: claim.intakeId, reason: "authority_transition_uncertain" };
  }

  const reserved = await preflight.authority.transition({
    intakeId: claim.intakeId,
    fence: claim.fence,
    fromStatus: claim.status,
    toStatus: "SHEETS_QUEUED",
    queueStatus: "PENDING",
    detail: "sheets_projection_reserved",
    now,
  });
  if (!reserved.ok) {
    return { status: "blocked", reason: "authority_transition_blocked" };
  }

  const appended = await appendRows(config, token, "Discovery intake!A:K", [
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

  if (!appended) {
    const after = await readIntakeQueue(config, token);
    const retry = sheetsReconcileStatus(after, intakeId, meta, digest);
    if (retry.kind === "match") {
      const outcome = await finalizeSheetsQueued(
        preflight.authority,
        claim.intakeId,
        claim.fence,
        "SHEETS_QUEUED",
        retry.queueStatus,
        now,
      );
      if (outcome === "completed") return { status: "queued" };
      if (outcome === "blocked") return { status: "blocked", reason: "authority_transition_blocked" };
      return { status: "uncertain", intakeId: claim.intakeId, reason: "authority_transition_uncertain" };
    }
    if (retry.kind === "absent") {
      await preflight.authority.transition({
        intakeId: claim.intakeId,
        fence: claim.fence,
        fromStatus: "SHEETS_QUEUED",
        toStatus: "QUARANTINED",
        detail: "sheets_append_uncertain",
        now,
      });
      return { status: "quarantined", intakeId: claim.intakeId };
    }
    await preflight.authority.transition({
      intakeId: claim.intakeId,
      fence: claim.fence,
      fromStatus: "SHEETS_QUEUED",
      toStatus: "QUARANTINED",
      detail: retry.reason,
      now,
    });
    return { status: "quarantined", intakeId: claim.intakeId };
  }

  const outcome = await finalizeSheetsQueued(
    preflight.authority,
    claim.intakeId,
    claim.fence,
    "SHEETS_QUEUED",
    "PENDING",
    now,
  );
  if (outcome === "completed") return { status: "queued" };
  if (outcome === "blocked") return { status: "blocked", reason: "authority_transition_blocked" };
  return { status: "uncertain", intakeId: claim.intakeId, reason: "authority_transition_uncertain" };
}
