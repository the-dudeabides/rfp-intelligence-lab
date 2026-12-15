import { type WriterAuthorityConfig, writerAuthorityConfigFromEnv } from "./writer-authority.server";

export type DigestDeliveryLifecycleStatus =
  | "PENDING"
  | "CLAIMED"
  | "SENDING"
  | "SENT"
  | "FAILED_RETRYABLE"
  | "QUARANTINED";

export type DigestDeliveryClaimResult =
  | { ok: true; fence: number; status: DigestDeliveryLifecycleStatus; replayed?: boolean }
  | {
      ok: false;
      reason: string;
      alreadyDelivered?: true;
      authoritativeAttemptId?: string;
      discoveryRunId?: string;
      providerMessageId?: string;
      opportunityIds?: string[];
      fence?: number;
      status?: "SENT";
    };

export type DigestDeliveryTransitionResult = { ok: true; status: DigestDeliveryLifecycleStatus } | { ok: false; reason: string };

export interface DigestDeliveryAuthorityStore {
  claim(input: {
    attemptId: string;
    digestRunId: string;
    discoveryRunId: string;
    recipientEmail: string;
    opportunityIds: string[];
    workerOwner: string;
    now: number;
  }): Promise<DigestDeliveryClaimResult>;

  verify(attemptId: string, fence: number, now: number): Promise<boolean>;

  transition(input: {
    attemptId: string;
    fence: number;
    fromStatus: DigestDeliveryLifecycleStatus;
    toStatus: DigestDeliveryLifecycleStatus;
    providerMessageId?: string;
    failureClass?: string;
    detail?: string;
    now: number;
  }): Promise<DigestDeliveryTransitionResult>;

  implementationLabel(): string;
}

async function digestRpc(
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
    return { ok: false, reason: `digest_delivery_rpc_http_${result.status}` };
  }
  return { ok: true, data: await result.json() };
}

export function createSupabaseDigestDeliveryAuthorityStore(config: WriterAuthorityConfig): DigestDeliveryAuthorityStore {
  return {
    implementationLabel: () => "supabase-hosted",

    async claim(input) {
      const rpc = await digestRpc(config, "rfp_digest_delivery_claim", {
        p_attempt_id: input.attemptId,
        p_digest_run_id: input.digestRunId,
        p_discovery_run_id: input.discoveryRunId,
        p_recipient_email: input.recipientEmail,
        p_opportunity_ids: input.opportunityIds,
        p_worker_owner: input.workerOwner,
        p_now_ms: input.now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as {
        claimed?: boolean;
        fence?: number;
        status?: DigestDeliveryLifecycleStatus;
        reason?: string;
        replayed?: boolean;
        already_delivered?: boolean;
        attempt_id?: string;
        discovery_run_id?: string;
        provider_message_id?: string;
        opportunity_ids?: string[];
      } | null;
      if (data?.already_delivered === true) {
        const delivered: Extract<DigestDeliveryClaimResult, { ok: false }> = {
          ok: false,
          reason: data.reason || "already_delivered",
          alreadyDelivered: true,
          status: "SENT",
        };
        if (data.attempt_id) delivered.authoritativeAttemptId = data.attempt_id;
        if (data.discovery_run_id) delivered.discoveryRunId = data.discovery_run_id;
        if (data.provider_message_id) delivered.providerMessageId = data.provider_message_id;
        if (Array.isArray(data.opportunity_ids)) {
          delivered.opportunityIds = data.opportunity_ids.map(String);
        }
        if (Number.isFinite(data.fence)) delivered.fence = Number(data.fence);
        return delivered;
      }
      if (!data?.claimed || !Number.isFinite(data.fence)) {
        return { ok: false, reason: data?.reason || "digest_delivery_claim_rejected" };
      }
      return {
        ok: true,
        fence: Number(data.fence),
        status: data.status || "CLAIMED",
        replayed: data.replayed === true,
      };
    },

    async verify(attemptId, fence, now) {
      const rpc = await digestRpc(config, "rfp_digest_delivery_verify", {
        p_attempt_id: attemptId,
        p_fence: fence,
        p_now_ms: now,
      });
      if (!rpc.ok) return false;
      return (rpc.data as { valid?: boolean } | null)?.valid === true;
    },

    async transition(input) {
      const rpc = await digestRpc(config, "rfp_digest_delivery_transition", {
        p_attempt_id: input.attemptId,
        p_fence: input.fence,
        p_from_status: input.fromStatus,
        p_to_status: input.toStatus,
        p_provider_message_id: input.providerMessageId || "",
        p_failure_class: input.failureClass || "",
        p_detail: input.detail || "",
        p_now_ms: input.now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as { ok?: boolean; status?: DigestDeliveryLifecycleStatus; reason?: string } | null;
      if (!data?.ok) return { ok: false, reason: data?.reason || "digest_delivery_transition_rejected" };
      return { ok: true, status: data.status || input.toStatus };
    },
  };
}

type MemoryAttempt = {
  attemptId: string;
  digestRunId: string;
  recipientEmail: string;
  discoveryRunId: string;
  status: DigestDeliveryLifecycleStatus;
  fence: number;
  opportunityIds: string[];
  workerOwner: string;
  providerMessageId: string;
};

export type MemoryDigestDeliveryAuthorityOptions = {
  administrativePause?: () => boolean;
  writerStatePresent?: () => boolean;
};

function digestDeliveryTransitionAllowed(input: {
  row: MemoryAttempt;
  toStatus: DigestDeliveryLifecycleStatus;
  failureClass?: string;
  providerMessageId?: string;
}): string | null {
  const { row, toStatus, failureClass, providerMessageId } = input;
  const failure = (failureClass || "").trim();
  if (row.status === "SENT" || row.status === "FAILED_RETRYABLE") {
    return "attempt_terminal_immutable";
  }
  if (row.status === "QUARANTINED") {
    return "quarantined_requires_reconcile";
  }
  if (toStatus === "SENDING") {
    if (row.status !== "CLAIMED") return "invalid_lifecycle_transition";
    return null;
  }
  if (toStatus === "SENT") {
    if (row.status !== "SENDING") return "invalid_lifecycle_transition";
    if (!(providerMessageId || "").trim()) return "provider_message_id_required_for_sent";
    return null;
  }
  if (toStatus === "FAILED_RETRYABLE") {
    if (row.status === "CLAIMED") {
      if (row.providerMessageId.trim()) return "invalid_lifecycle_transition";
      if (!failure) return "failure_class_required_for_retryable_failure";
      return null;
    }
    if (row.status === "SENDING") {
      if (!failure) return "failure_class_required_for_definite_non_delivery";
      return null;
    }
    return "invalid_lifecycle_transition";
  }
  if (toStatus === "QUARANTINED") {
    if (row.status !== "SENDING") return "invalid_lifecycle_transition";
    return null;
  }
  return "invalid_target_status";
}

/** Process-local simulated digest delivery ownership for isolated unit tests. */
export function createMemoryDigestDeliveryAuthorityStore(
  options: MemoryDigestDeliveryAuthorityOptions = {},
): DigestDeliveryAuthorityStore {
  const administrativePause = options.administrativePause ?? (() => false);
  const writerStatePresent = options.writerStatePresent ?? (() => true);
  let tail: Promise<unknown> = Promise.resolve();
  const attempts = new Map<string, MemoryAttempt>();
  const activeSlot = new Map<string, string>();

  function slotKey(digestRunId: string, recipientEmail: string): string {
    return `${digestRunId}::${recipientEmail.toLowerCase()}`;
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
        const email = input.recipientEmail.toLowerCase();
        const key = slotKey(input.digestRunId, email);
        const sent = [...attempts.values()].find(
          (a) => a.digestRunId === input.digestRunId && a.recipientEmail === email && a.status === "SENT",
        );
        if (sent) {
          return {
            ok: false as const,
            reason: "Authoritative delivery already completed for recipient",
            alreadyDelivered: true,
            authoritativeAttemptId: sent.attemptId,
            discoveryRunId: sent.discoveryRunId,
            providerMessageId: sent.providerMessageId,
            opportunityIds: [...sent.opportunityIds],
            fence: sent.fence,
            status: "SENT" as const,
          };
        }
        const heldId = activeSlot.get(key);
        if (heldId && heldId !== input.attemptId) {
          return { ok: false as const, reason: "Active digest delivery attempt already held for recipient" };
        }
        const existing = attempts.get(input.attemptId);
        if (existing) {
          return { ok: true as const, fence: existing.fence, status: existing.status, replayed: true };
        }
        const priorFences = [...attempts.values()].filter(
          (a) => a.digestRunId === input.digestRunId && a.recipientEmail === email,
        );
        const fence = priorFences.reduce((max, a) => Math.max(max, a.fence), 0) + 1;
        attempts.set(input.attemptId, {
          attemptId: input.attemptId,
          digestRunId: input.digestRunId,
          recipientEmail: email,
          discoveryRunId: input.discoveryRunId,
          status: "CLAIMED",
          fence,
          opportunityIds: [...input.opportunityIds],
          workerOwner: input.workerOwner,
          providerMessageId: "",
        });
        activeSlot.set(key, input.attemptId);
        return { ok: true as const, fence, status: "CLAIMED" as const };
      });
    },

    async verify(attemptId, fence, _now) {
      return serialized(() => {
        const row = attempts.get(attemptId);
        if (!row || row.fence !== fence) return false;
        return row.status !== "SENT" && row.status !== "FAILED_RETRYABLE";
      });
    },

    async transition(input) {
      return serialized(() => {
        const row = attempts.get(input.attemptId);
        if (!row || row.fence !== input.fence) return { ok: false as const, reason: "fence_mismatch" };
        if (row.status !== input.fromStatus) return { ok: false as const, reason: "status_mismatch" };
        if (input.toStatus === "SENDING") {
          if (!writerStatePresent()) {
            return { ok: false as const, reason: "writer_state_row_missing" };
          }
          if (administrativePause()) {
            return {
              ok: false as const,
              reason: "Administrative pause blocks digest delivery coordination",
            };
          }
        }
        const transitionReason = digestDeliveryTransitionAllowed({
          row,
          toStatus: input.toStatus,
          ...(input.failureClass !== undefined ? { failureClass: input.failureClass } : {}),
          ...(input.providerMessageId !== undefined ? { providerMessageId: input.providerMessageId } : {}),
        });
        if (transitionReason) return { ok: false as const, reason: transitionReason };
        if (row.providerMessageId.trim() && !(input.providerMessageId || "").trim()) {
          return { ok: false as const, reason: "provider_message_id_immutable" };
        }
        row.status = input.toStatus;
        if ((input.providerMessageId || "").trim()) row.providerMessageId = input.providerMessageId!.trim();
        const key = slotKey(row.digestRunId, row.recipientEmail);
        if (input.toStatus === "SENT" || input.toStatus === "FAILED_RETRYABLE") {
          activeSlot.delete(key);
        }
        return { ok: true as const, status: input.toStatus };
      });
    },
  };
}

let sharedMemoryDigestDeliveryAuthority: DigestDeliveryAuthorityStore | null = null;

export function createDigestDeliveryAuthorityStore(env: unknown, mode: "supabase" | "memory"): DigestDeliveryAuthorityStore {
  if (mode === "memory") {
    if (!sharedMemoryDigestDeliveryAuthority) {
      sharedMemoryDigestDeliveryAuthority = createMemoryDigestDeliveryAuthorityStore();
    }
    return sharedMemoryDigestDeliveryAuthority;
  }
  return createSupabaseDigestDeliveryAuthorityStore(writerAuthorityConfigFromEnv(env));
}

/** Reset process-local digest authority (isolated tests only). */
export function resetMemoryDigestDeliveryAuthorityForTests(): void {
  sharedMemoryDigestDeliveryAuthority = null;
}