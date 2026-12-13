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

export type MutationGateResult = { ok: true } | { ok: false; reason: string };

export interface WriterAuthorityStore {
  /** Linearizable writer session acquisition (compare-and-swap on fence). */
  tryAcquire(input: {
    owner: string;
    windowId: string;
    mode: "intelligence" | "manual";
    ttlMs: number;
    now: number;
  }): Promise<AcquireResult>;

  verify(session: WriterSession, now: number): boolean;

  /** Exclusive mutation slot; must be held through canonical Sheets commit. */
  beginCanonicalMutation(session: WriterSession, requestId: string, now: number): Promise<MutationGateResult>;

  endCanonicalMutation(session: WriterSession, requestId: string, outcome: "committed" | "aborted" | "uncertain"): Promise<void>;

  release(session: WriterSession, now: number): Promise<void>;

  /** For app decision path: manual only when intelligence session not held. */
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

    verify(session, now) {
      return (
        row.mode === session.mode &&
        row.owner === session.owner &&
        row.windowId === session.windowId &&
        row.fence === session.fence &&
        row.expiresAtMs > now
      );
    },

    async beginCanonicalMutation(session, requestId, now) {
      return serialized(() => {
        if (!this.verify(session, now)) return { ok: false, reason: "Writer authority session invalid at mutation boundary" };
        if (row.inflightRequestId && row.inflightRequestId !== requestId) {
          return { ok: false, reason: "Another canonical mutation is in flight" };
        }
        row.inflightRequestId = requestId;
        return { ok: true };
      });
    },

    async endCanonicalMutation(session, requestId, outcome) {
      await serialized(() => {
        if (row.inflightRequestId === requestId) row.inflightRequestId = "";
        if (outcome === "aborted" && this.verify(session, Date.now())) {
          row.mode = "paused";
          row.owner = "";
          row.windowId = "";
        }
      });
    },

    async release(session, now) {
      await serialized(() => {
        if (!this.verify(session, now)) return;
        row.mode = "paused";
        row.owner = "";
        row.windowId = "";
        row.inflightRequestId = "";
      });
    },

    async effectiveAppWriterMode(envWriterMode, now) {
      return serialized(() => {
        if (envWriterMode === "paused") return "paused";
        const held = sessionFromRow(row);
        if (held && held.expiresAtMs > now && held.mode === "intelligence") return "intelligence";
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
    return { ok: false, reason: `Writer authority RPC failed (${result.status})` };
  }
  return { ok: true, data: await result.json() };
}

/** Durable authority when Lovable/Supabase RPC is provisioned (see WRITER-AUTHORITY-DEPENDENCY.md). */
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

    verify(session, now) {
      void session;
      void now;
      return true;
    },

    async beginCanonicalMutation(session, requestId, now) {
      const rpc = await supabaseRpc(config, "rfp_begin_canonical_mutation", {
        p_owner: session.owner,
        p_window_id: session.windowId,
        p_fence: session.fence,
        p_request_id: requestId,
        p_now_ms: now,
      });
      if (!rpc.ok) return { ok: false, reason: rpc.reason };
      const data = rpc.data as { allowed?: boolean; reason?: string } | null;
      if (!data?.allowed) return { ok: false, reason: data?.reason || "Mutation gate closed" };
      return { ok: true };
    },

    async endCanonicalMutation(session, requestId, outcome) {
      await supabaseRpc(config, "rfp_end_canonical_mutation", {
        p_owner: session.owner,
        p_fence: session.fence,
        p_request_id: requestId,
        p_outcome: outcome,
      });
    },

    async release(session, now) {
      await supabaseRpc(config, "rfp_release_writer_session", {
        p_owner: session.owner,
        p_fence: session.fence,
        p_now_ms: now,
      });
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

export function writerAuthorityConfigFromEnv(env: unknown): WriterAuthorityConfig {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  const get = (key: string) => {
    if (typeof bindings[key] === "string") return String(bindings[key]);
    return typeof process !== "undefined" ? process.env[key] || "" : "";
  };
  const mode = get("RFP_WRITER_AUTHORITY_MODE") === "supabase" ? "supabase" : "memory";
  return {
    mode,
    supabaseUrl: get("RFP_SUPABASE_URL") || get("SUPABASE_URL"),
    supabaseServiceKey: get("RFP_SUPABASE_SERVICE_ROLE_KEY") || get("SUPABASE_SERVICE_ROLE_KEY"),
  };
}

export function createWriterAuthorityStore(env: unknown): WriterAuthorityStore {
  const config = writerAuthorityConfigFromEnv(env);
  if (config.mode === "supabase") return createSupabaseWriterAuthorityStore(config);
  return createMemoryWriterAuthorityStore();
}

export function writerAuthorityProductionReady(env: unknown): boolean {
  const config = writerAuthorityConfigFromEnv(env);
  return config.mode === "supabase" && Boolean(config.supabaseUrl && config.supabaseServiceKey);
}