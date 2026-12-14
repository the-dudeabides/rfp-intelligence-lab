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
  | { ok: false; reason: string };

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
      } | null;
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

/** Process-local simulated digest delivery ownership for isolated unit tests. */
export function createMemoryDigestDeliveryAuthorityStore(): DigestDeliveryAuthorityStore {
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
        const email = input.recipientEmail.toLowerCase();
        const key = slotKey(input.digestRunId, email);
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
        if (input.toStatus === "SENT" && !input.providerMessageId) {
          return { ok: false as const, reason: "provider_message_id_required_for_sent" };
        }
        row.status = input.toStatus;
        if (input.providerMessageId) row.providerMessageId = input.providerMessageId;
        const key = slotKey(row.digestRunId, row.recipientEmail);
        if (input.toStatus === "SENT" || input.toStatus === "FAILED_RETRYABLE") {
          activeSlot.delete(key);
        }
        return { ok: true as const, status: input.toStatus };
      });
    },
  };
}

export function createDigestDeliveryAuthorityStore(env: unknown, mode: "supabase" | "memory"): DigestDeliveryAuthorityStore {
  if (mode === "memory") return createMemoryDigestDeliveryAuthorityStore();
  return createSupabaseDigestDeliveryAuthorityStore(writerAuthorityConfigFromEnv(env));
}