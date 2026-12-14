/**
 * Authoritative writer coordination (ENG-16 adapter boundary).
 * Google Sheets lease rows are advisory only; this store must serialize acquisition and mutation fences.
 */

export type WriterAuthorityMode = "memory" | "supabase";

export type WriterAuthorityConfig = {
  mode: WriterAuthorityMode;
  supabaseUrl: string;
  supabaseServiceKey: string;
};

export type WriterSession = {
  owner: string;
  windowId: string;
  fence: number;
  expiresAtMs: number;
  mode: "intelligence" | "manual";
};

export type AcquireResult =
  | { ok: true; session: WriterSession }
  | { ok: false; reason: string; fence: number | null };

export type MutationGateDisposition = "granted" | "in_flight" | "committed_replay" | "rejected";

export type MutationGateResult =
  | { ok: true; disposition: "granted" }
  | { ok: false; reason: string; disposition?: MutationGateDisposition };

export type MutationEndResult = { ok: true } | { ok: false; reason: string };

export type ReleaseResult = { ok: true } | { ok: false; reason: string };

export type ReconcileResult = { ok: true } | { ok: false; reason: string };

export interface WriterAuthorityStore {
  tryAcquire(input: {
    owner: string;
    windowId: string;
    mode: "intelligence" | "manual";
    ttlMs: number;
    now: number;
  }): Promise<AcquireResult>;

  verify(session: WriterSession, now: number): Promise<boolean>;

  beginCanonicalMutation(session: WriterSession, requestId: string, now: number): Promise<MutationGateResult>;

  endCanonicalMutation(
    session: WriterSession,
    requestId: string,
    outcome: "committed" | "aborted" | "uncertain",
    now: number,
  ): Promise<MutationEndResult>;

  reconcileUncertainMutation(
    session: WriterSession,
    requestId: string,
    resolution: "committed_external" | "aborted_external",
    now: number,
  ): Promise<ReconcileResult>;

  release(session: WriterSession, now: number): Promise<ReleaseResult>;

  effectiveAppWriterMode(envWriterMode: string, now: number): Promise<string>;

  implementationLabel(): string;
}

type AuthorityRow = {
  mode: "paused" | "intelligence" | "manual";
  owner: string;
  windowId: string;
  fence: number;
  expiresAtMs: number;
  inflightRequestId: string;
  uncertainRequestId: string;
  uncertainSinceMs: number;
  administrativePause: boolean;
  committedRequestIds: Set<string>;
};

function sessionFromRow(row: AuthorityRow): WriterSession | null {
  if (row.mode !== "intelligence" && row.mode !== "manual") return null;
  if (!row.owner || row.expiresAtMs <= 0) return null;
  return {
    owner: row.owner,
    windowId: row.windowId,
    fence: row.fence,
    expiresAtMs: row.expiresAtMs,
    mode: row.mode,
  };
}

function sessionValid(row: AuthorityRow, session: WriterSession, now: number): boolean {
  return (
    row.mode === session.mode &&
    row.owner === session.owner &&
    row.windowId === session.windowId &&
    row.fence === session.fence &&
    row.expiresAtMs > now
  );
}

/** Process-local serializable store — simulates exclusion in tests, not multi-instance hosted safety. */
export function createMemoryWriterAuthorityStore(): WriterAuthorityStore {
  let tail: Promise<unknown> = Promise.resolve();
  const row: AuthorityRow = {
    mode: "paused",
    owner: "",
    windowId: "",
    fence: 0,
    expiresAtMs: 0,
    inflightRequestId: "",
    uncertainRequestId: "",
    uncertainSinceMs: 0,
    administrativePause: false,
    committedRequestIds: new Set<string>(),
  };

  function serialized<T>(fn: () => T | Promise<T>): Promise<T> {
    const task = tail.then(fn);
    tail = task.catch(() => {});
    return task;
  }

  return {
    implementationLabel: () => "memory-simulated",

    async tryAcquire(input) {
      return serialized(() => {
        if (row.administrativePause) {
          return {
            ok: false as const,
            reason: "Administrative pause blocks new writer session acquisition",
            fence: row.fence,
          };
        }
        if (row.uncertainRequestId) {
          return {
            ok: false as const,
            reason: "Uncertain mutation quarantined; reconcile before acquiring",
            fence: row.fence,
          };
        }
        const held = sessionFromRow(row);
        if (held && held.expiresAtMs > input.now && held.owner !== input.owner) {
          return { ok: false as const, reason: "Writer authority held by another owner", fence: held.fence };
        }
        if (row.inflightRequestId) {
          return { ok: false as const, reason: "Canonical mutation in flight", fence: row.fence };
        }
        const nextFence = row.fence + 1;
        row.mode = input.mode;
        row.owner = input.owner;
        row.windowId = input.windowId;
        row.fence = nextFence;
        row.expiresAtMs = input.now + input.ttlMs;
        return {
          ok: true as const,
          session: {
            owner: input.owner,
            windowId: input.windowId,
            fence: nextFence,
            expiresAtMs: row.expiresAtMs,
            mode: input.mode,
          },
        };
      });
    },

    async verify(session, now) {
      return serialized(() => {
        if (!sessionValid(row, session, now)) return false;
        if (row.administrativePause && !row.inflightRequestId && !row.uncertainRequestId) {
          return false;
        }
        return true;
      });
    },

    async beginCanonicalMutation(session, requestId, now) {
      return serialized(() => {
        if (!sessionValid(row, session, now)) {
          return { ok: false, reason: "Writer authority session invalid at mutation boundary" };
        }
        if (row.uncertainRequestId) {
          return { ok: false, reason: "Uncertain mutation quarantined; reconcile before retry" };
        }
        if (row.committedRequestIds.has(requestId)) {
          return {
            ok: false,
            disposition: "committed_replay",
            reason: "Canonical mutation already committed for this request ID",
          };
        }
        if (row.inflightRequestId === requestId) {
          return {
            ok: false,
            disposition: "in_flight",
            reason: "Canonical mutation already in flight for this request ID",
          };
        }
        if (row.administrativePause) {
          return {
            ok: false,
            disposition: "rejected",
            reason: "Administrative pause blocks new canonical mutations",
          };
        }
        if (row.inflightRequestId) {
          return { ok: false, disposition: "rejected", reason: "Another canonical mutation is in flight" };
        }
        row.inflightRequestId = requestId;
        return { ok: true, disposition: "granted" };
      });
    },

    async endCanonicalMutation(session, requestId, outcome, now) {
      return serialized(() => {
        if (row.inflightRequestId !== requestId) {
          return { ok: false, reason: "Inflight request mismatch at mutation end" };
        }
        if (!sessionValid(row, session, now) && outcome !== "uncertain") {
          return { ok: false, reason: "Writer authority session mismatch at mutation end" };
        }
        if (outcome === "uncertain") {
          row.uncertainRequestId = requestId;
          row.uncertainSinceMs = now;
          return { ok: true };
        }
        row.inflightRequestId = "";
        if (outcome === "committed") {
          row.committedRequestIds.add(requestId);
        }
        if (row.uncertainRequestId === requestId) {
          row.uncertainRequestId = "";
          row.uncertainSinceMs = 0;
        }
        if (outcome === "aborted" && sessionValid(row, session, now)) {
          row.mode = "paused";
          row.owner = "";
          row.windowId = "";
        }
        return { ok: true };
      });
    },

    async reconcileUncertainMutation(session, requestId, resolution, now) {
      return serialized(() => {
        if (!sessionValid(row, session, now)) {
          return { ok: false, reason: "Writer authority session mismatch at reconciliation" };
        }
        if (row.uncertainRequestId !== requestId) {
          return { ok: false, reason: "No matching uncertain mutation to reconcile" };
        }
        row.inflightRequestId = "";
        row.uncertainRequestId = "";
        row.uncertainSinceMs = 0;
        if (resolution === "committed_external") {
          row.committedRequestIds.add(requestId);
        }
        if (resolution === "aborted_external") {
          row.mode = "paused";
          row.owner = "";
          row.windowId = "";
        }
        return { ok: true };
      });
    },

    async release(session, now) {
      return serialized(() => {
        if (!sessionValid(row, session, now)) {
          return { ok: false, reason: "Writer authority session invalid at release" };
        }
        if (row.inflightRequestId || row.uncertainRequestId) {
          return { ok: false, reason: "Inflight or uncertain mutation must complete or reconcile before release" };
        }
        row.mode = "paused";
        row.owner = "";
        row.windowId = "";
        row.inflightRequestId = "";
        return { ok: true };
      });
    },

    async effectiveAppWriterMode(envWriterMode, now) {
      return serialized(() => {
        if (envWriterMode === "paused") return "paused";
        if (row.uncertainRequestId || row.inflightRequestId) return "paused";
        if (row.administrativePause) return "paused";
        const held = sessionFromRow(row);
        if (held && held.expiresAtMs > now) return held.mode;
        return envWriterMode;
      });
    },
  };
}

async function supabaseRpc(
  config: WriterAuthorityConfig,
  fn: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; data: unknown } | { ok: false; reason: string }> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    return { ok: false, reason: "Supabase writer authority credentials unavailable" };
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
    const detail = await result.text().catch(() => "");
    return { ok: false, reason: `Writer authority RPC failed (${result.status})${detail ? `: ${detail.slice(0, 200)}` : ""}` };
  }
  return { ok: true, data: await result.json() };
}

/** Durable authority when Supabase RPC is provisioned (see supabase/migrations and WRITER-AUTHORITY-DEPENDENCY.md). */
export function createSupabaseWriterAuthorityStore(config: WriterAuthorityConfig): WriterAuthorityStore {
  return {
    implementationLabel: () => "supabase-hosted",

    async tryAcquire(input) {
      const rpc = await supabaseRpc(config, "rfp_acquire_writer_session", {
        p_owner: input.owner,
        p_window_id: input.windowId,
        p_mode: input.mode,
        p_ttl_ms: input.ttlMs,
        p_now_ms: input.now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason, fence: null };
      const data = rpc.data as { acquired?: boolean; fence?: number; expires_at_ms?: number; reason?: string } | null;
      if (!data?.acquired || !Number.isFinite(data.fence)) {
        return { ok: false, reason: data?.reason || "Writer authority acquisition rejected", fence: data?.fence ?? null };
      }
      return {
        ok: true,
        session: {
          owner: input.owner,
          windowId: input.windowId,
          fence: Number(data.fence),
          expiresAtMs: Number(data.expires_at_ms),
          mode: input.mode,
        },
      };
    },

    async verify(session, now) {
      const rpc = await supabaseRpc(config, "rfp_verify_writer_session", {
        p_owner: session.owner,
        p_window_id: session.windowId,
        p_mode: session.mode,
        p_fence: session.fence,
        p_now_ms: now,
      });
      if (!rpc.ok) return false;
      const data = rpc.data as { valid?: boolean } | null;
      return data?.valid === true;
    },

    async beginCanonicalMutation(session, requestId, now) {
      const rpc = await supabaseRpc(config, "rfp_begin_canonical_mutation", {
        p_owner: session.owner,
        p_window_id: session.windowId,
        p_fence: session.fence,
        p_request_id: requestId,
        p_now_ms: now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason, disposition: "rejected" };
      const data = rpc.data as { allowed?: boolean; disposition?: string; reason?: string } | null;
      if (data?.allowed === true) {
        return { ok: true, disposition: "granted" };
      }
      const disposition = data?.disposition;
      const mapped: MutationGateDisposition | undefined =
        disposition === "in_flight" || disposition === "committed_replay" || disposition === "rejected"
          ? disposition
          : undefined;
      return {
        ok: false,
        reason: data?.reason || "Mutation gate closed",
        disposition: mapped ?? "rejected",
      };
    },

    async endCanonicalMutation(session, requestId, outcome, now) {
      const rpc = await supabaseRpc(config, "rfp_end_canonical_mutation", {
        p_owner: session.owner,
        p_fence: session.fence,
        p_request_id: requestId,
        p_outcome: outcome,
        p_now_ms: now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as { ok?: boolean; reason?: string } | null;
      if (!data?.ok) return { ok: false, reason: data?.reason || "Mutation end rejected" };
      return { ok: true };
    },

    async reconcileUncertainMutation(session, requestId, resolution, now) {
      const rpc = await supabaseRpc(config, "rfp_reconcile_uncertain_mutation", {
        p_owner: session.owner,
        p_fence: session.fence,
        p_request_id: requestId,
        p_resolution: resolution,
        p_now_ms: now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as { ok?: boolean; reason?: string } | null;
      if (!data?.ok) return { ok: false, reason: data?.reason || "Reconciliation rejected" };
      return { ok: true };
    },

    async release(session, now) {
      const rpc = await supabaseRpc(config, "rfp_release_writer_session", {
        p_owner: session.owner,
        p_fence: session.fence,
        p_now_ms: now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as { released?: boolean; reason?: string } | null;
      if (!data?.released) return { ok: false, reason: data?.reason || "Writer release rejected" };
      return { ok: true };
    },

    async effectiveAppWriterMode(envWriterMode, now) {
      const rpc = await supabaseRpc(config, "rfp_effective_app_writer_mode", {
        p_env_mode: envWriterMode,
        p_now_ms: now,
      });
      if (!rpc.ok) return "paused";
      const data = rpc.data as { mode?: string } | null;
      return data?.mode || "paused";
    },
  };
}

function envBindingString(env: unknown, key: string): string {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  if (typeof bindings[key] === "string") return String(bindings[key]).trim();
  return typeof process !== "undefined" ? (process.env[key] || "").trim() : "";
}

/** Hosted supabase or explicitly opted-in isolated memory tests only. */
export function parseWriterAuthorityMode(env: unknown): WriterAuthorityMode | null {
  const raw = envBindingString(env, "RFP_WRITER_AUTHORITY_MODE").toLowerCase();
  if (raw === "supabase") return "supabase";
  if (raw === "memory" && envBindingString(env, "RFP_WRITER_AUTHORITY_ALLOW_MEMORY") === "true") return "memory";
  return null;
}

export function writerAuthorityConfigFromEnv(env: unknown): WriterAuthorityConfig {
  const mode = parseWriterAuthorityMode(env) ?? "supabase";
  return {
    mode,
    supabaseUrl: envBindingString(env, "RFP_SUPABASE_URL") || envBindingString(env, "SUPABASE_URL"),
    supabaseServiceKey:
      envBindingString(env, "RFP_SUPABASE_SERVICE_ROLE_KEY") || envBindingString(env, "SUPABASE_SERVICE_ROLE_KEY"),
  };
}

/** Fails closed: no session acquisition or mutation gates without explicit authority configuration. */
export function createDeniedWriterAuthorityStore(reason = "Writer authority not configured"): WriterAuthorityStore {
  return {
    implementationLabel: () => "denied-unconfigured",
    async tryAcquire() {
      return { ok: false, reason, fence: null };
    },
    async verify() {
      return false;
    },
    async beginCanonicalMutation() {
      return { ok: false, reason, disposition: "rejected" };
    },
    async endCanonicalMutation() {
      return { ok: false, reason };
    },
    async reconcileUncertainMutation() {
      return { ok: false, reason };
    },
    async release() {
      return { ok: false, reason };
    },
    async effectiveAppWriterMode(envWriterMode) {
      return envWriterMode === "manual" || envWriterMode === "intelligence" ? "paused" : envWriterMode || "paused";
    },
  };
}

export function createWriterAuthorityStore(env: unknown): WriterAuthorityStore {
  const mode = parseWriterAuthorityMode(env);
  const config = writerAuthorityConfigFromEnv(env);
  if (mode === "supabase") return createSupabaseWriterAuthorityStore(config);
  if (mode === "memory") return createMemoryWriterAuthorityStore();
  return createDeniedWriterAuthorityStore();
}

let productionReadyProbe: { at: number; value: boolean } | null = null;
const PRODUCTION_READY_TTL_MS = 30_000;

/** Test-only: clears cached production-readiness probe. */
export function resetWriterAuthorityProductionReadyCache(): void {
  productionReadyProbe = null;
}

/** Verified operational authority (RPC probe), not credential presence alone. */
export async function writerAuthorityProductionReady(env: unknown): Promise<boolean> {
  const config = writerAuthorityConfigFromEnv(env);
  if (config.mode !== "supabase" || !config.supabaseUrl || !config.supabaseServiceKey) return false;
  const now = Date.now();
  if (productionReadyProbe && now - productionReadyProbe.at < PRODUCTION_READY_TTL_MS) {
    return productionReadyProbe.value;
  }
  const rpc = await supabaseRpc(config, "rfp_writer_authority_probe", {});
  const value = rpc.ok && (rpc.data as { ok?: boolean } | null)?.ok === true;
  productionReadyProbe = { at: now, value };
  return value;
}