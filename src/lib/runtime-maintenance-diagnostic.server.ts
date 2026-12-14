import {
  applicationOrigin,
  digestRecipientEmails,
  infrastructureEnvPresence,
  type RegistryConfig,
} from "./registry-config.server";
import { machineAccessToken, readRegistrySnapshot } from "./sheets-registry.server";
import { parseWriterAuthorityMode, writerAuthorityConfigFromEnv } from "./writer-authority.server";
import { configuredWriterMode, runWriterSafetyPreflight } from "./writer-safety-preflight.server";

export type MaintenanceDiagnostic = {
  ok: boolean;
  authorizedWith: "coordinator" | "intake";
  infrastructureEnv: ReturnType<typeof infrastructureEnvPresence>;
  safety: {
    configuredWriterMode: string;
    configuredAuthorityMode: string | null;
    canonicalWritebackEnabled: boolean;
    digestDeliveryEnabled: boolean;
    digestRecipientCount: number;
    supabaseRpcProbe: "success" | "failure" | "skipped";
    administrativePause: boolean | null;
    googleMachineTokenExchange: "success" | "failure" | "skipped";
    registryReadConnectivity: "success" | "failure" | "skipped";
    overallMaintenanceReadiness: "ready" | "blocked" | "degraded";
    preflightReasons: string[];
  };
};

async function probeSupabase(env: unknown): Promise<{
  probe: "success" | "failure" | "skipped";
  administrativePause: boolean | null;
  reason: string | null;
}> {
  const mode = parseWriterAuthorityMode(env);
  const config = writerAuthorityConfigFromEnv(env);
  if (mode !== "supabase" || !config.supabaseUrl || !config.supabaseServiceKey) {
    return { probe: "skipped", administrativePause: null, reason: null };
  }
  const url = config.supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/rfp_writer_authority_readiness";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: config.supabaseServiceKey,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  if (res.ok) {
    const data = (await res.json()) as { ok?: boolean; reason?: string; administrative_pause?: boolean };
    return {
      probe: data?.ok ? "success" : "failure",
      administrativePause: typeof data?.administrative_pause === "boolean" ? data.administrative_pause : null,
      reason: data?.reason || null,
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
  if (!legacy.ok) return { probe: "failure", administrativePause: null, reason: `writer_probe_rpc_http_${legacy.status}` };
  const data = (await legacy.json()) as { ok?: boolean; reason?: string };
  return {
    probe: data?.ok ? "success" : "failure",
    administrativePause: null,
    reason: data?.reason || null,
  };
}

export async function buildMaintenanceDiagnostic(
  env: unknown,
  config: RegistryConfig,
  authorizedWith: "coordinator" | "intake",
): Promise<MaintenanceDiagnostic> {
  const writer = configuredWriterMode(env, config);
  const authorityMode = parseWriterAuthorityMode(env);
  const writeback = (env as Record<string, string>)?.["RFP_ENABLE_WRITEBACK"] === "true" || config.writeEnabled;
  const preflight = await runWriterSafetyPreflight(env, config, {
    requireOperationalSupabase: false,
    requireWriteback: false,
  });
  const supabase = await probeSupabase(env);

  let googleMachineTokenExchange: MaintenanceDiagnostic["safety"]["googleMachineTokenExchange"] = "skipped";
  let registryReadConnectivity: MaintenanceDiagnostic["safety"]["registryReadConnectivity"] = "skipped";

  if (config.machineRefreshToken) {
    const token = await machineAccessToken(config);
    googleMachineTokenExchange = token ? "success" : "failure";
    if (token) {
      const snapshot = await readRegistrySnapshot(config, token);
      registryReadConnectivity = snapshot ? "success" : "failure";
    }
  }

  const blockedReasons = preflight.ok ? [] : preflight.reasons;
  const readiness =
    blockedReasons.length > 0
      ? "blocked"
      : supabase.probe === "failure"
        ? "degraded"
        : googleMachineTokenExchange === "failure"
          ? "degraded"
          : "ready";

  return {
    ok: true,
    authorizedWith,
    infrastructureEnv: infrastructureEnvPresence(env),
    safety: {
      configuredWriterMode: writer.mode,
      configuredAuthorityMode: authorityMode,
      canonicalWritebackEnabled: writeback,
      digestDeliveryEnabled: config.digestDeliveryEnabled,
      digestRecipientCount: digestRecipientEmails(env).length,
      supabaseRpcProbe: supabase.probe,
      administrativePause: supabase.administrativePause,
      googleMachineTokenExchange,
      registryReadConnectivity,
      overallMaintenanceReadiness: readiness,
      preflightReasons: blockedReasons,
    },
  };
}

export function diagnosticContainsNoSecrets(body: MaintenanceDiagnostic, secrets: string[]): boolean {
  const serialized = JSON.stringify(body);
  return secrets.every((s) => !s || !serialized.includes(s));
}

export function applicationOriginCheck(config: RegistryConfig): string {
  return applicationOrigin(config);
}