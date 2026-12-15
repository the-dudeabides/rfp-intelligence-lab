import type { RegistryConfig } from "./registry-config.server";

/** Canonical production registry spreadsheet — never mutate under acceptance mode. */
export const CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID = "1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM";

function envFlag(env: unknown, key: string): boolean {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  const raw =
    typeof bindings[key] === "string"
      ? String(bindings[key]).trim()
      : typeof process !== "undefined"
        ? (process.env[key] || "").trim()
        : "";
  return raw === "true";
}

/**
 * Hosted acceptance deployments must use a noncanonical registry and keep production
 * writeback/digest switches disabled. Returns a human-readable violation or null when safe.
 */
export function acceptanceIsolationViolation(env: unknown, config: RegistryConfig): string | null {
  if (!envFlag(env, "RFP_ACCEPTANCE_MODE")) return null;
  if (config.sheet === CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID) {
    return "Acceptance mode cannot target the canonical production registry spreadsheet";
  }
  if (config.writeEnabled) return "Acceptance mode requires RFP_ENABLE_WRITEBACK=false";
  if (config.digestDeliveryEnabled) {
    return "Acceptance mode requires RFP_DIGEST_DELIVERY_ENABLED=false";
  }
  return null;
}

export function registryParityWithCanonical(config: RegistryConfig): boolean {
  return config.sheet === CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID;
}