import { writerAuthorityConfigFromEnv, type WriterAuthorityConfig } from "./writer-authority.server";

export type DiscoveryIntakeLifecycleStatus = "CLAIMED" | "SHEETS_QUEUED" | "COMPLETED" | "QUARANTINED";

export type DiscoveryIntakeClaimResult =
  | {
      ok: true;
      intakeId: string;
      fence: number;
      status: DiscoveryIntakeLifecycleStatus;
      replayed?: boolean;
      needsSheets: boolean;
    }
  | {
      ok: false;
      reason: string;
      conflict?: true;
      alreadyCompleted?: true;
      intakeId?: string;
      fence?: number;
      queueStatus?: string;
      status?: DiscoveryIntakeLifecycleStatus;
    };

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
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as {
        claimed?: boolean;
        conflict?: boolean;
        already_completed?: boolean;
        replayed?: boolean;
        intake_id?: string;
        fence?: number;
        status?: DiscoveryIntakeLifecycleStatus;
        queue_status?: string;
        needs_sheets?: boolean;
        reason?: string;
      } | null;
      if (data?.conflict === true) {
        const conflict: Extract<DiscoveryIntakeClaimResult, { ok: false }> = {
          ok: false,
          reason: data.reason || "payload_digest_mismatch",
          conflict: true,
        };
        if (data.intake_id) conflict.intakeId = data.intake_id;
        if (Number.isFinite(data.fence)) conflict.fence = Number(data.fence);
        if (data.status) conflict.status = data.status;
        return conflict;
      }
      if (data?.already_completed === true && data.intake_id) {
        const completed: Extract<DiscoveryIntakeClaimResult, { ok: false }> = {
          ok: false,
          reason: "already_completed",
          alreadyCompleted: true,
          intakeId: data.intake_id,
          queueStatus: data.queue_status || "PENDING",
        };
        if (Number.isFinite(data.fence)) completed.fence = Number(data.fence);
        if (data.status) completed.status = data.status;
        return completed;
      }
      if (!data?.claimed || !data.intake_id || !Number.isFinite(data.fence)) {
        return { ok: false, reason: data?.reason || "discovery_intake_claim_rejected" };
      }
      return {
        ok: true,
        intakeId: data.intake_id,
        fence: Number(data.fence),
        status: data.status || "CLAIMED",
        replayed: data.replayed === true,
        needsSheets: data.needs_sheets === true,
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
};

export type MemoryDiscoveryIntakeAuthorityOptions = {
  administrativePause?: () => boolean;
  writerStatePresent?: () => boolean;
};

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
          return { ok: false as const, reason: "writer_state_row_missing" };
        }
        if (administrativePause()) {
          return {
            ok: false as const,
            reason: "Administrative pause blocks digest delivery coordination",
          };
        }
        const key = identityKey(input.discoveryRunId, input.requestId);
        const existing = byIdentity.get(key);
        if (existing) {
          if (existing.payloadDigest !== input.payloadDigest) {
            return {
              ok: false as const,
              reason: "payload_digest_mismatch",
              conflict: true,
              intakeId: existing.intakeId,
              fence: existing.fence,
              status: existing.status,
            };
          }
          if (existing.status === "SHEETS_QUEUED" || existing.status === "COMPLETED") {
            return {
              ok: false as const,
              reason: "already_completed",
              alreadyCompleted: true,
              intakeId: existing.intakeId,
              fence: existing.fence,
              queueStatus: existing.queueStatus || "PENDING",
              status: existing.status,
            };
          }
          return {
            ok: true as const,
            intakeId: existing.intakeId,
            fence: existing.fence,
            status: existing.status,
            replayed: true,
            needsSheets: existing.status === "CLAIMED" || existing.status === "QUARANTINED",
          };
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
        });
        return {
          ok: true as const,
          intakeId,
          fence: 1,
          status: "CLAIMED" as const,
          needsSheets: true,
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