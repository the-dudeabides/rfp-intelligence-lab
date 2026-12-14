import type { RegistryConfig } from "./registry-config.server";
import {
  createSupabaseWriterAuthorityStore,
  createMemoryWriterAuthorityStore,
  parseWriterAuthorityMode,
  writerAuthorityConfigFromEnv,
  type WriterAuthorityConfig,
  type WriterAuthorityStore,
} from "./writer-authority.server";

const VALID_APP_WRITER_MODES = new Set(["paused", "intelligence", "manual"]);

export type WriterSafetyPreflightOptions = {
  /** Canonical ingestion / acquisition requires operational Supabase authority in hosted configuration. */
  requireOperationalSupabase?: boolean;
  /** Block when application writeback is disabled or missing. */
  requireWriteback?: boolean;
  /** Permits explicit memory authority for isolated local acceptance only. */
  allowIsolatedMemoryAuthority?: boolean;
};

export type WriterSafetyPreflightSuccess = {
  ok: true;
  authority: WriterAuthorityStore;
  authorityConfig: WriterAuthorityConfig;
  authorityMode: "supabase" | "memory";
  writerAuthorityProductionReady: boolean;
  probeReason: string | null;
  administrativePause: boolean | null;
};

export type WriterSafetyPreflightFailure = {
  ok: false;
  reasons: string[];
};

export type WriterSafetyPreflightResult = WriterSafetyPreflightSuccess | WriterSafetyPreflightFailure;

function envString(env: unknown, key: string): string {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  if (typeof bindings[key] === "string") return String(bindings[key]).trim();
  if (typeof process !== "undefined") return (process.env[key] || "").trim();
  return "";
}

export function configuredWriterMode(env: unknown, config: RegistryConfig): { mode: string; valid: boolean } {
  const mode = envString(env, "RFP_WRITER_MODE") || config.writerMode || "";
  const normalized = mode || "paused";
  return { mode: normalized, valid: VALID_APP_WRITER_MODES.has(normalized) };
}

async function supabaseProbe(
  config: WriterAuthorityConfig,
): Promise<{
  ok: boolean;
  reason: string | null;
  administrativePause: boolean | null;
}> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    return { ok: false, reason: "Supabase writer authority credentials unavailable", administrativePause: null };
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
  if (readiness.ok) {
    const data = (await readiness.json()) as {
      ok?: boolean;
      reason?: string;
      administrative_pause?: boolean;
    };
    return {
      ok: data?.ok === true,
      reason: data?.reason || (data?.ok ? null : "Writer authority readiness probe failed"),
      administrativePause: typeof data?.administrative_pause === "boolean" ? data.administrative_pause : null,
    };
  }
  const legacyUrl = config.supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/rfp_writer_authority_probe";
  const legacy = await fetch(legacyUrl, {
    method: "POST",
    headers: {
      apikey: config.supabaseServiceKey,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  if (!legacy.ok) {
    const detail = await legacy.text().catch(() => "");
    return {
      ok: false,
      reason: `Writer authority RPC probe failed (${legacy.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      administrativePause: null,
    };
  }
  const data = (await legacy.json()) as { ok?: boolean; reason?: string };
  return {
    ok: data?.ok === true,
    reason: data?.reason || (data?.ok ? null : "Writer authority probe failed"),
    administrativePause: null,
  };
}

/**
 * Fail-closed gate before any hosted canonical mutation, coordinator acquisition, or digest production send.
 */
export async function runWriterSafetyPreflight(
  env: unknown,
  config: RegistryConfig,
  options: WriterSafetyPreflightOptions = {},
): Promise<WriterSafetyPreflightResult> {
  const reasons: string[] = [];
  const requireOperational = options.requireOperationalSupabase !== false;
  const requireWriteback = options.requireWriteback === true;

  if (!envString(env, "RFP_WRITER_AUTHORITY_MODE")) {
    reasons.push("RFP_WRITER_AUTHORITY_MODE missing");
  }
  const authorityMode = parseWriterAuthorityMode(env);
  if (!authorityMode) {
    if (envString(env, "RFP_WRITER_AUTHORITY_MODE").toLowerCase() === "memory") {
      reasons.push("Memory writer authority requires RFP_WRITER_AUTHORITY_ALLOW_MEMORY=true (isolated tests only)");
    } else {
      reasons.push("RFP_WRITER_AUTHORITY_MODE missing or invalid (expected supabase for hosted operation)");
    }
  }

  const authorityConfig = writerAuthorityConfigFromEnv(env);
  if (authorityMode === "supabase") {
    if (!authorityConfig.supabaseUrl) reasons.push("RFP_SUPABASE_URL missing");
    if (!authorityConfig.supabaseServiceKey) reasons.push("RFP_SUPABASE_SERVICE_ROLE_KEY missing");
  }

  const writer = configuredWriterMode(env, config);
  if (!writer.valid) reasons.push("RFP_WRITER_MODE missing or invalid");
  if (writer.mode === "paused") reasons.push("Writer mode paused");

  const writebackFlag = envString(env, "RFP_ENABLE_WRITEBACK");
  if (requireWriteback) {
    if (writebackFlag !== "true") reasons.push("RFP_ENABLE_WRITEBACK is not true");
  } else if (writebackFlag && writebackFlag !== "true" && writebackFlag !== "false") {
    reasons.push("RFP_ENABLE_WRITEBACK invalid");
  }

  let probeOk = false;
  let probeReason: string | null = null;
  let administrativePause: boolean | null = null;
  if (authorityMode === "supabase" && authorityConfig.supabaseUrl && authorityConfig.supabaseServiceKey) {
    const probe = await supabaseProbe(authorityConfig);
    probeOk = probe.ok;
    probeReason = probe.reason;
    administrativePause = probe.administrativePause;
    if (!probe.ok) reasons.push(probe.reason || "Supabase writer authority probe failed");
    if (probe.administrativePause === true) reasons.push("Administrative pause active");
  } else if (requireOperational && authorityMode !== "memory") {
    reasons.push("Operational Supabase writer authority required");
  }

  if (requireOperational && authorityMode === "memory" && !options.allowIsolatedMemoryAuthority) {
    reasons.push("Hosted memory writer authority denied");
  }
  if (requireOperational && !authorityMode) {
    reasons.push("Operational writer authority unavailable");
  }

  if (reasons.length) return { ok: false, reasons: [...new Set(reasons)] };

  const resolvedMode = authorityMode as "supabase" | "memory";
  const authority: WriterAuthorityStore =
    resolvedMode === "supabase"
      ? createSupabaseWriterAuthorityStore(authorityConfig)
      : createMemoryWriterAuthorityStore();

  const writerAuthorityProductionReady = resolvedMode === "supabase" && probeOk;

  return {
    ok: true,
    authority,
    authorityConfig,
    authorityMode: resolvedMode,
    writerAuthorityProductionReady,
    probeReason,
    administrativePause,
  };
}