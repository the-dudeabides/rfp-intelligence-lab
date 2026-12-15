import { writerAuthorityConfigFromEnv, type WriterAuthorityConfig } from "./writer-authority.server";

export type DiscoveryIntakeLifecycleStatus = "CLAIMED" | "SHEETS_QUEUED" | "COMPLETED" | "QUARANTINED";

export type DiscoveryIntakeClaimDisposition =
  | "execution_grant"
  | "in_flight"
  | "completed_replay"
  | "uncertain"
  | "rejected";

export type DiscoveryIntakeSheetsProjection = "grant" | "holder" | "none";

export type DiscoveryIntakeClaimResult =
  | {
      ok: true;
      intakeId: string;
      fence: number;
      status: DiscoveryIntakeLifecycleStatus;
      workerOwner: string;
      disposition: DiscoveryIntakeClaimDisposition;
      sheetsProjection: DiscoveryIntakeSheetsProjection;
      replayed?: boolean;
    }
  | {
      ok: false;
      reason: string;
      disposition: DiscoveryIntakeClaimDisposition;
      conflict?: true;
      alreadyCompleted?: true;
      quarantined?: true;
      inFlight?: true;
      intakeId?: string;
      fence?: number;
      workerOwner?: string;
      queueStatus?: string;
      status?: DiscoveryIntakeLifecycleStatus;
    };

export type DiscoveryIntakeRecoverResult =
  | {
      ok: true;
      intakeId: string;
      fence: number;
      status: DiscoveryIntakeLifecycleStatus;
      workerOwner: string;
      disposition: "execution_grant";
      sheetsProjection: "grant";
    }
  | { ok: false; reason: string; status?: DiscoveryIntakeLifecycleStatus; fence?: number };

export type DiscoveryIntakeTransitionResult =
  | { ok: true; status: DiscoveryIntakeLifecycleStatus; queueStatus?: string }
  | { ok: false; reason: string };

export interface DiscoveryIntakeAuthorityStore {
  claim(input: {
    discoveryRunId: string;
    requestId: string;
    payloadDigest: string;
    workerOwner: string;
    now: number;
  }): Promise<DiscoveryIntakeClaimResult>;

  recover(input: {
    intakeId: string;
    payloadDigest: string;
    workerOwner: string;
    fence: number;
    now: number;
  }): Promise<DiscoveryIntakeRecoverResult>;

  transition(input: {
    intakeId: string;
    fence: number;
    fromStatus: DiscoveryIntakeLifecycleStatus;
    toStatus: DiscoveryIntakeLifecycleStatus;
    queueStatus?: string;
    detail?: string;
    now: number;
  }): Promise<DiscoveryIntakeTransitionResult>;

  implementationLabel(): string;
}

async function intakeRpc(
  config: WriterAuthorityConfig,
  fn: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; data: unknown } | { ok: false; reason: string }> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    return { ok: false, reason: "supabase_credentials_unavailable" };
  }
  const url = config.supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/" + fn;
  const result = await fetch(url, {
    method: "POST",
    headers: {
      apikey: config.supabaseServiceKey,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!result.ok) {
    return { ok: false, reason: `discovery_intake_rpc_http_${result.status}` };
  }
  return { ok: true, data: await result.json() };
}

function parseSheetsProjection(raw: string | undefined): DiscoveryIntakeSheetsProjection {
  if (raw === "grant" || raw === "holder") return raw;
  return "none";
}

type ClaimRpcPayload = {
  claimed?: boolean;
  conflict?: boolean;
  already_completed?: boolean;
  quarantined?: boolean;
  disposition?: DiscoveryIntakeClaimDisposition;
  reason?: string;
  intake_id?: string;
  fence?: number;
  status?: DiscoveryIntakeLifecycleStatus;
  worker_owner?: string;
  queue_status?: string;
  sheets_projection?: string;
  replayed?: boolean;
};

function mapClaimPayload(data: ClaimRpcPayload | null): DiscoveryIntakeClaimResult {
  const disposition = data?.disposition || "rejected";
  if (data?.conflict === true) {
    const conflict: Extract<DiscoveryIntakeClaimResult, { ok: false }> = {
      ok: false,
      reason: data.reason || "payload_digest_mismatch",
      disposition: "rejected",
      conflict: true,
    };
    if (data.intake_id) conflict.intakeId = data.intake_id;
    if (Number.isFinite(data.fence)) conflict.fence = Number(data.fence);
    if (data.status) conflict.status = data.status;
    if (data.worker_owner) conflict.workerOwner = data.worker_owner;
    return conflict;
  }
  if (data?.already_completed === true && data.intake_id) {
    const completed: Extract<DiscoveryIntakeClaimResult, { ok: false }> = {
      ok: false,
      reason: "already_completed",
      disposition: "completed_replay",
      alreadyCompleted: true,
      intakeId: data.intake_id,
      queueStatus: data.queue_status || "PENDING",
    };
    if (Number.isFinite(data.fence)) completed.fence = Number(data.fence);
    if (data.status) completed.status = data.status;
    if (data.worker_owner) completed.workerOwner = data.worker_owner;
    return completed;
  }
  if (data?.quarantined === true) {
    const uncertain: Extract<DiscoveryIntakeClaimResult, { ok: false }> = {
      ok: false,
      reason: data.reason || "quarantined_claim_requires_fenced_recovery",
      disposition: "uncertain",
      quarantined: true,
    };
    if (data.intake_id) uncertain.intakeId = data.intake_id;
    if (Number.isFinite(data.fence)) uncertain.fence = Number(data.fence);
    if (data.status) uncertain.status = data.status;
    if (data.worker_owner) uncertain.workerOwner = data.worker_owner;
    return uncertain;
  }
  if (data?.claimed !== true || !data.intake_id || !Number.isFinite(data.fence)) {
    const blocked: Extract<DiscoveryIntakeClaimResult, { ok: false }> = {
      ok: false,
      reason: data?.reason || "discovery_intake_claim_rejected",
      disposition,
    };
    if (disposition === "in_flight") blocked.inFlight = true;
    if (data?.queue_status) blocked.queueStatus = data.queue_status;
    if (data?.intake_id) blocked.intakeId = data.intake_id;
    if (Number.isFinite(data?.fence)) blocked.fence = Number(data?.fence);
    if (data?.status) blocked.status = data.status;
    if (data?.worker_owner) blocked.workerOwner = data.worker_owner;
    return blocked;
  }
  const sheetsProjection = parseSheetsProjection(data.sheets_projection);
  return {
    ok: true,
    intakeId: data.intake_id,
    fence: Number(data.fence),
    status: data.status || "CLAIMED",
    workerOwner: data.worker_owner || "discovery-intake",
    disposition: disposition === "execution_grant" ? "execution_grant" : "in_flight",
    sheetsProjection,
    replayed: data.replayed === true,
  };
}

export function createSupabaseDiscoveryIntakeAuthorityStore(
  config: WriterAuthorityConfig,
): DiscoveryIntakeAuthorityStore {
  return {
    implementationLabel: () => "supabase-hosted",

    async claim(input) {
      const rpc = await intakeRpc(config, "rfp_discovery_intake_claim", {
        p_discovery_run_id: input.discoveryRunId,
        p_request_id: input.requestId,
        p_payload_digest: input.payloadDigest,
        p_worker_owner: input.workerOwner,
        p_now_ms: input.now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason, disposition: "rejected" };
      return mapClaimPayload((rpc.data as ClaimRpcPayload) || null);
    },

    async recover(input) {
      const rpc = await intakeRpc(config, "rfp_discovery_intake_recover", {
        p_intake_id: input.intakeId,
        p_payload_digest: input.payloadDigest,
        p_worker_owner: input.workerOwner,
        p_fence: input.fence,
        p_now_ms: input.now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as {
        ok?: boolean;
        reason?: string;
        intake_id?: string;
        fence?: number;
        status?: DiscoveryIntakeLifecycleStatus;
        worker_owner?: string;
      } | null;
      if (data?.ok !== true || !data.intake_id || !Number.isFinite(data.fence)) {
        const fail: DiscoveryIntakeRecoverResult = {
          ok: false,
          reason: data?.reason || "discovery_intake_recover_rejected",
        };
        if (data?.status) fail.status = data.status;
        if (Number.isFinite(data?.fence)) fail.fence = Number(data?.fence);
        return fail;
      }
      return {
        ok: true,
        intakeId: data.intake_id,
        fence: Number(data.fence),
        status: data.status || "CLAIMED",
        workerOwner: data.worker_owner || input.workerOwner,
        disposition: "execution_grant",
        sheetsProjection: "grant",
      };
    },

    async transition(input) {
      const rpc = await intakeRpc(config, "rfp_discovery_intake_transition", {
        p_intake_id: input.intakeId,
        p_fence: input.fence,
        p_from_status: input.fromStatus,
        p_to_status: input.toStatus,
        p_queue_status: input.queueStatus || "",
        p_detail: input.detail || "",
        p_now_ms: input.now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as { ok?: boolean; status?: DiscoveryIntakeLifecycleStatus; queue_status?: string; reason?: string } | null;
      if (!data?.ok) return { ok: false, reason: data?.reason || "discovery_intake_transition_rejected" };
      const result: Extract<DiscoveryIntakeTransitionResult, { ok: true }> = {
        ok: true,
        status: data.status || input.toStatus,
      };
      if (data.queue_status) result.queueStatus = data.queue_status;
      return result;
    },
  };
}

type MemoryIntakeRow = {
  intakeId: string;
  discoveryRunId: string;
  requestId: string;
  payloadDigest: string;
  status: DiscoveryIntakeLifecycleStatus;
  fence: number;
  queueStatus: string;
  workerOwner: string;
};

export type MemoryDiscoveryIntakeAuthorityOptions = {
  administrativePause?: () => boolean;
  writerStatePresent?: () => boolean;
};

function claimExistingRow(
  existing: MemoryIntakeRow,
  payloadDigest: string,
  workerOwner: string,
): DiscoveryIntakeClaimResult {
  if (existing.payloadDigest !== payloadDigest) {
    return {
      ok: false,
      reason: "payload_digest_mismatch",
      disposition: "rejected",
      conflict: true,
      intakeId: existing.intakeId,
      fence: existing.fence,
      status: existing.status,
      workerOwner: existing.workerOwner,
    };
  }
  if (existing.status === "COMPLETED") {
    return {
      ok: false,
      reason: "already_completed",
      disposition: "completed_replay",
      alreadyCompleted: true,
      intakeId: existing.intakeId,
      fence: existing.fence,
      queueStatus: existing.queueStatus || "PENDING",
      status: existing.status,
      workerOwner: existing.workerOwner,
    };
  }
  if (existing.status === "SHEETS_QUEUED") {
    return {
      ok: false,
      reason: "sheets_projection_in_progress",
      disposition: "in_flight",
      inFlight: true,
      intakeId: existing.intakeId,
      fence: existing.fence,
      queueStatus: existing.queueStatus || "PENDING",
      status: existing.status,
      workerOwner: existing.workerOwner,
    };
  }
  if (existing.status === "QUARANTINED") {
    return {
      ok: false,
      reason: "quarantined_claim_requires_fenced_recovery",
      disposition: "uncertain",
      quarantined: true,
      intakeId: existing.intakeId,
      fence: existing.fence,
      status: existing.status,
      workerOwner: existing.workerOwner,
    };
  }
  if (existing.workerOwner !== workerOwner) {
    return {
      ok: false,
      reason: "active_execution_holder_mismatch",
      disposition: "in_flight",
      inFlight: true,
      intakeId: existing.intakeId,
      fence: existing.fence,
      status: existing.status,
      workerOwner: existing.workerOwner,
    };
  }
  return {
    ok: true,
    intakeId: existing.intakeId,
    fence: existing.fence,
    status: existing.status,
    workerOwner: existing.workerOwner,
    disposition: "in_flight",
    sheetsProjection: "holder",
    replayed: true,
  };
}

export function createMemoryDiscoveryIntakeAuthorityStore(
  options: MemoryDiscoveryIntakeAuthorityOptions = {},
): DiscoveryIntakeAuthorityStore {
  const administrativePause = options.administrativePause ?? (() => false);
  const writerStatePresent = options.writerStatePresent ?? (() => true);
  let tail: Promise<unknown> = Promise.resolve();
  const byIdentity = new Map<string, MemoryIntakeRow>();

  function identityKey(discoveryRunId: string, requestId: string): string {
    return `${discoveryRunId}:${requestId}`;
  }

  function serialized<T>(fn: () => T | Promise<T>): Promise<T> {
    const task = tail.then(fn);
    tail = task.catch(() => {});
    return task;
  }

  return {
    implementationLabel: () => "memory-simulated",

    async claim(input) {
      return serialized(() => {
        if (!writerStatePresent()) {
          return { ok: false as const, reason: "writer_state_row_missing", disposition: "rejected" as const };
        }
        if (administrativePause()) {
          return {
            ok: false as const,
            reason: "Administrative pause blocks digest delivery coordination",
            disposition: "rejected" as const,
          };
        }
        const key = identityKey(input.discoveryRunId, input.requestId);
        const existing = byIdentity.get(key);
        if (existing) {
          return claimExistingRow(existing, input.payloadDigest, input.workerOwner);
        }
        const intakeId = key;
        byIdentity.set(key, {
          intakeId,
          discoveryRunId: input.discoveryRunId,
          requestId: input.requestId,
          payloadDigest: input.payloadDigest,
          status: "CLAIMED",
          fence: 1,
          queueStatus: "",
          workerOwner: input.workerOwner,
        });
        return {
          ok: true as const,
          intakeId,
          fence: 1,
          status: "CLAIMED" as const,
          workerOwner: input.workerOwner,
          disposition: "execution_grant" as const,
          sheetsProjection: "grant" as const,
        };
      });
    },

    async recover(input) {
      return serialized(() => {
        const row = [...byIdentity.values()].find((r) => r.intakeId === input.intakeId);
        if (!row) return { ok: false as const, reason: "intake_claim_not_found" };
        if (row.status !== "QUARANTINED") {
          return { ok: false as const, reason: "recovery_requires_quarantined_status", status: row.status };
        }
        if (row.payloadDigest !== input.payloadDigest) {
          return { ok: false as const, reason: "payload_digest_mismatch", status: row.status };
        }
        if (row.fence !== input.fence) {
          return { ok: false as const, reason: "fence_mismatch", status: row.status, fence: row.fence };
        }
        row.status = "CLAIMED";
        row.fence += 1;
        row.workerOwner = input.workerOwner;
        return {
          ok: true as const,
          intakeId: row.intakeId,
          fence: row.fence,
          status: "CLAIMED" as const,
          workerOwner: row.workerOwner,
          disposition: "execution_grant" as const,
          sheetsProjection: "grant" as const,
        };
      });
    },

    async transition(input) {
      return serialized(() => {
        const row = [...byIdentity.values()].find((r) => r.intakeId === input.intakeId);
        if (!row || row.fence !== input.fence) return { ok: false as const, reason: "fence_mismatch" };
        if (row.status !== input.fromStatus) return { ok: false as const, reason: "status_mismatch" };
        if (input.toStatus === "SHEETS_QUEUED" && administrativePause()) {
          return {
            ok: false as const,
            reason: "Administrative pause blocks digest delivery coordination",
          };
        }
        row.status = input.toStatus;
        if (input.queueStatus) row.queueStatus = input.queueStatus;
        const result: Extract<DiscoveryIntakeTransitionResult, { ok: true }> = {
          ok: true,
          status: input.toStatus,
        };
        if (input.queueStatus) result.queueStatus = input.queueStatus;
        return result;
      });
    },
  };
}

let sharedMemoryDiscoveryIntakeAuthority: DiscoveryIntakeAuthorityStore | null = null;

export function createDiscoveryIntakeAuthorityStore(
  env: unknown,
  mode: "supabase" | "memory",
): DiscoveryIntakeAuthorityStore {
  if (mode === "memory") {
    if (!sharedMemoryDiscoveryIntakeAuthority) {
      sharedMemoryDiscoveryIntakeAuthority = createMemoryDiscoveryIntakeAuthorityStore();
    }
    return sharedMemoryDiscoveryIntakeAuthority;
  }
  return createSupabaseDiscoveryIntakeAuthorityStore(writerAuthorityConfigFromEnv(env));
}

/** Reset process-local intake authority (isolated tests only). */
export function resetMemoryDiscoveryIntakeAuthorityForTests(): void {
  sharedMemoryDiscoveryIntakeAuthority = null;
}