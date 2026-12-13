import { digestReturnTo } from "./email-deep-link";

export type RegistryConfig = {
  clientId: string;
  secret: string;
  sheet: string;
  redirect: string;
  allowed: string[];
  writeEnabled: boolean;
  writerMode: string;
  intakeSecret: string;
  coordinatorSecret: string;
  machineRefreshToken: string;
  digestDeliveryEnabled: boolean;
  digestFromEmail: string;
};

function binding(env: unknown, key: string): string {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  if (typeof bindings[key] === "string") return String(bindings[key]);
  return typeof process !== "undefined" ? process.env[key] || "" : "";
}

export function allowedEmails(env: unknown): string[] {
  return [binding(env, "GOOGLE_ALLOWED_EMAILS"), binding(env, "GOOGLE_ADDITIONAL_ALLOWED_EMAILS")]
    .flatMap((value) => value.split(","))
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}

export function registryConfig(env: unknown): RegistryConfig | null {
  const clientId = binding(env, "GOOGLE_CLIENT_ID");
  const secret = binding(env, "GOOGLE_CLIENT_SECRET");
  const sheet = binding(env, "GOOGLE_SPREADSHEET_ID");
  const redirect = binding(env, "GOOGLE_REDIRECT_URI");
  const allowed = allowedEmails(env);
  if (!clientId || !secret || !/^[\w-]+$/.test(sheet) || redirect !== "https://rfp-intelligence-lab.lovable.app/api/auth/google/callback" || !allowed.length) {
    return null;
  }
  return {
    clientId,
    secret,
    sheet,
    redirect,
    allowed,
    writeEnabled: binding(env, "RFP_ENABLE_WRITEBACK") === "true",
    writerMode: binding(env, "RFP_WRITER_MODE") || "paused",
    intakeSecret: binding(env, "RFP_DISCOVERY_INTAKE_SECRET"),
    coordinatorSecret: binding(env, "RFP_COORDINATOR_SECRET"),
    machineRefreshToken: binding(env, "RFP_REGISTRY_REFRESH_TOKEN"),
    digestDeliveryEnabled: binding(env, "RFP_DIGEST_DELIVERY_ENABLED") === "true",
    digestFromEmail: binding(env, "RFP_DIGEST_FROM_EMAIL"),
  };
}

export function applicationOrigin(config: RegistryConfig): string {
  return new URL(config.redirect).origin;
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
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match?.[1]) return false;
  const token = match[1];
  if (token.length !== secret.length) return false;
  let ok = 0;
  for (let i = 0; i < token.length; i++) ok |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return ok === 0;
}

export { digestReturnTo };