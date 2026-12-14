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
  | { status: "quarantined"; intakeId: string };

function sheetsReconcileStatus(
  rows: unknown[][],
  intakeId: string,
): { found: boolean; queueStatus: string } {
  const existing = rows.slice(1).find((r) => String(r[0] ?? "") === intakeId);
  if (!existing) return { found: false, queueStatus: "" };
  return { found: true, queueStatus: String(existing[6] ?? "PENDING") };
}

async function finalizeSheetsQueued(
  authority: DiscoveryIntakeAuthorityStore,
  intakeId: string,
  fence: number,
  fromStatus: DiscoveryIntakeLifecycleStatus,
  queueStatus: string,
  now: number,
): Promise<boolean> {
  const queued = await authority.transition({
    intakeId,
    fence,
    fromStatus,
    toStatus: "SHEETS_QUEUED",
    queueStatus,
    now,
  });
  if (!queued.ok) return false;
  await authority.transition({
    intakeId,
    fence,
    fromStatus: "SHEETS_QUEUED",
    toStatus: "COMPLETED",
    queueStatus,
    now,
  });
  return true;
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
  const claim = await preflight.authority.claim({
    discoveryRunId: meta.discoveryRunId,
    requestId: meta.requestId,
    payloadDigest: digest,
    workerOwner: "discovery-http-intake",
    now,
  });

  if (!claim.ok) {
    if (claim.conflict) return { status: "conflict", reason: claim.reason };
    if (claim.alreadyCompleted) {
      return { status: "duplicate", queueStatus: claim.queueStatus || "PENDING" };
    }
    return { status: "unavailable", reason: claim.reason };
  }

  if (!claim.needsSheets) {
    return { status: "queued" };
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
  const reconcile = sheetsReconcileStatus(rows, intakeId);
  if (reconcile.found) {
    const ok = await finalizeSheetsQueued(
      preflight.authority,
      claim.intakeId,
      claim.fence,
      claim.status,
      reconcile.queueStatus,
      now,
    );
    if (ok) return { status: "duplicate", queueStatus: reconcile.queueStatus };
    return { status: "quarantined", intakeId: claim.intakeId };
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
    const retry = sheetsReconcileStatus(after, intakeId);
    if (retry.found) {
      await finalizeSheetsQueued(preflight.authority, claim.intakeId, claim.fence, claim.status, retry.queueStatus, now);
      return { status: "queued" };
    }
    await preflight.authority.transition({
      intakeId: claim.intakeId,
      fence: claim.fence,
      fromStatus: claim.status,
      toStatus: "QUARANTINED",
      detail: "sheets_append_uncertain",
      now,
    });
    return { status: "quarantined", intakeId: claim.intakeId };
  }

  await finalizeSheetsQueued(preflight.authority, claim.intakeId, claim.fence, claim.status, "PENDING", now);
  return { status: "queued" };
}