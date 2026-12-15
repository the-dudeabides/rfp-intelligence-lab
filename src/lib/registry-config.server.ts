import { digestReturnTo } from "./email-deep-link";

export type RegistryConfig = {
  origin: string;
  clientId: string;
  secret: string;
  sheet: string;
  redirect: string;
  allowed: string[];
  digestRecipients: string[];
  writeEnabled: boolean;
  writerMode: string;
  intakeSecret: string;
  coordinatorSecret: string;
  machineRefreshToken: string;
  digestDeliveryEnabled: boolean;
  digestFromEmail: string;
  digestTestRecipient: string;
  digestTestSendAuthorized: boolean;
  digestTestGmailAuthorized: boolean;
  /** Isolated ChatGPT staging workbook (never the canonical registry). */
  discoveryStagingSheet: string;
};

export type EnvBindingSource = "binding" | "process" | "none";

function readEnvString(env: unknown, key: string): { value: string; source: EnvBindingSource } {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  if (typeof bindings[key] === "string") {
    return { value: String(bindings[key]).trim(), source: "binding" };
  }
  if (typeof process !== "undefined") {
    const fromProcess = process.env[key];
    if (typeof fromProcess === "string") {
      return { value: fromProcess.trim(), source: "process" };
    }
  }
  return { value: "", source: "none" };
}

function binding(env: unknown, key: string): string {
  return readEnvString(env, key).value;
}

export function envVarPresence(env: unknown, key: string): { present: boolean; source: EnvBindingSource } {
  const { value, source } = readEnvString(env, key);
  return { present: value.length > 0, source: value.length > 0 ? source : "none" };
}

export const MACHINE_RUNTIME_ENV_KEYS = [
  "RFP_COORDINATOR_SECRET",
  "RFP_DISCOVERY_INTAKE_SECRET",
  "RFP_REGISTRY_REFRESH_TOKEN",
] as const;

export const INFRASTRUCTURE_DIAGNOSTIC_ENV_KEYS = [
  "RFP_APPLICATION_ORIGIN",
  ...MACHINE_RUNTIME_ENV_KEYS,
  "RFP_SUPABASE_URL",
  "RFP_SUPABASE_SERVICE_ROLE_KEY",
  "RFP_WRITER_AUTHORITY_MODE",
  "RFP_WRITER_MODE",
  "RFP_ENABLE_WRITEBACK",
  "RFP_DIGEST_DELIVERY_ENABLED",
  "RFP_DIGEST_FROM_EMAIL",
  "RFP_DIGEST_RECIPIENT_EMAILS",
] as const;

export function infrastructureEnvPresence(env: unknown): Record<
  (typeof INFRASTRUCTURE_DIAGNOSTIC_ENV_KEYS)[number],
  { present: boolean; source: EnvBindingSource }
> {
  return Object.fromEntries(INFRASTRUCTURE_DIAGNOSTIC_ENV_KEYS.map((key) => [key, envVarPresence(env, key)])) as Record<
    (typeof INFRASTRUCTURE_DIAGNOSTIC_ENV_KEYS)[number],
    { present: boolean; source: EnvBindingSource }
  >;
}

export const PRODUCTION_DIGEST_RECIPIENTS = ["josh.hirsch@gmail.com", "darian@helpingpeoplehelp.com"] as const;

export function digestRecipientEmails(env: unknown): string[] {
  const configured = binding(env, "RFP_DIGEST_RECIPIENT_EMAILS")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length) return [...new Set(configured)];
  return [...PRODUCTION_DIGEST_RECIPIENTS];
}

export function machineRuntimeEnvPresence(env: unknown): Record<
  (typeof MACHINE_RUNTIME_ENV_KEYS)[number],
  { present: boolean; source: EnvBindingSource }
> {
  return Object.fromEntries(MACHINE_RUNTIME_ENV_KEYS.map((key) => [key, envVarPresence(env, key)])) as Record<
    (typeof MACHINE_RUNTIME_ENV_KEYS)[number],
    { present: boolean; source: EnvBindingSource }
  >;
}

type MachineBearerGuardResult = { ok: true } | { ok: false; response: Response };

export function guardMachineBearer(
  request: Request,
  secret: string,
  credentialName: (typeof MACHINE_RUNTIME_ENV_KEYS)[number],
): MachineBearerGuardResult {
  if (!secret) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "Machine authentication not configured",
          credential: credentialName,
        },
        503,
      ),
    };
  }
  if (!bearerAuthorized(request, secret)) {
    return { ok: false, response: jsonResponse({ error: "Unauthorized" }, 401) };
  }
  return { ok: true };
}

/**
 * Operator routes that discovery runners may call without coordinator privilege.
 * Accepts either configured machine credential (constant-time per secret).
 */
export function guardCoordinatorOrIntakeBearer(
  request: Request,
  config: RegistryConfig,
): MachineBearerGuardResult {
  const hasCoordinator = Boolean(config.coordinatorSecret);
  const hasIntake = Boolean(config.intakeSecret);
  if (!hasCoordinator && !hasIntake) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "Machine authentication not configured",
          credentials: ["RFP_COORDINATOR_SECRET", "RFP_DISCOVERY_INTAKE_SECRET"],
        },
        503,
      ),
    };
  }
  if (hasCoordinator && bearerAuthorized(request, config.coordinatorSecret)) return { ok: true };
  if (hasIntake && bearerAuthorized(request, config.intakeSecret)) return { ok: true };
  return { ok: false, response: jsonResponse({ error: "Unauthorized" }, 401) };
}

export function allowedEmails(env: unknown): string[] {
  return [binding(env, "GOOGLE_ALLOWED_EMAILS"), binding(env, "GOOGLE_ADDITIONAL_ALLOWED_EMAILS")]
    .flatMap((value) => value.split(","))
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}

/** Explicit HTTPS application origin (no path, no trailing slash). Preview and production must each set their own value. */
export function configuredApplicationOrigin(env: unknown): string | null {
  const raw = binding(env, "RFP_APPLICATION_ORIGIN");
  if (!raw || raw.endsWith("/")) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
    if (parsed.origin !== raw) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function expectedOAuthRedirectUri(env: unknown): string | null {
  const origin = configuredApplicationOrigin(env);
  return origin ? `${origin}/api/auth/google/callback` : null;
}

export function registryConfig(env: unknown): RegistryConfig | null {
  const clientId = binding(env, "GOOGLE_CLIENT_ID");
  const secret = binding(env, "GOOGLE_CLIENT_SECRET");
  const sheet = binding(env, "GOOGLE_SPREADSHEET_ID");
  const redirect = binding(env, "GOOGLE_REDIRECT_URI");
  const origin = configuredApplicationOrigin(env);
  const expectedRedirect = expectedOAuthRedirectUri(env);
  const allowed = allowedEmails(env);
  if (
    !clientId ||
    !secret ||
    !/^[\w-]+$/.test(sheet) ||
    !origin ||
    !expectedRedirect ||
    redirect !== expectedRedirect ||
    !allowed.length
  ) {
    return null;
  }
  return {
    origin,
    clientId,
    secret,
    sheet,
    redirect,
    allowed,
    digestRecipients: digestRecipientEmails(env),
    writeEnabled: binding(env, "RFP_ENABLE_WRITEBACK") === "true",
    writerMode: binding(env, "RFP_WRITER_MODE") || "paused",
    intakeSecret: binding(env, "RFP_DISCOVERY_INTAKE_SECRET"),
    coordinatorSecret: binding(env, "RFP_COORDINATOR_SECRET"),
    machineRefreshToken: binding(env, "RFP_REGISTRY_REFRESH_TOKEN"),
    digestDeliveryEnabled: binding(env, "RFP_DIGEST_DELIVERY_ENABLED") === "true",
    digestFromEmail: binding(env, "RFP_DIGEST_FROM_EMAIL"),
    digestTestRecipient: binding(env, "RFP_DIGEST_TEST_RECIPIENT").toLowerCase(),
    digestTestSendAuthorized: binding(env, "RFP_DIGEST_TEST_SEND_AUTHORIZED") === "true",
    digestTestGmailAuthorized: binding(env, "RFP_DIGEST_TEST_GMAIL_AUTHORIZED") === "true",
    discoveryStagingSheet: binding(env, "GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID"),
  };
}

export function applicationOrigin(config: RegistryConfig): string {
  return config.origin;
}

export function guardOrigin(request: Request, config: RegistryConfig): boolean {
  return new URL(request.url).origin === applicationOrigin(config);
}

export const gatewayHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

export function jsonResponse(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: gatewayHeaders });
}

export function bearerAuthorized(request: Request, secret: string): boolean {
  const expected = secret.trim();
  if (!expected) return false;
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match?.[1]) return false;
  const token = match[1].trim();
  if (token.length !== expected.length) return false;
  let ok = 0;
  for (let i = 0; i < token.length; i++) ok |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  return ok === 0;
}

export { digestReturnTo };