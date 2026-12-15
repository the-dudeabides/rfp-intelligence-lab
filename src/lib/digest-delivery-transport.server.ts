import { renderDigestEmailHtml, type DigestEmailRenderInput } from "./digest-email-html.server";
import type { RegistryConfig } from "./registry-config.server";
import type { Opportunity } from "./registry-model";
import { machineAccessToken } from "./sheets-registry.server";

export type DigestDeliveryPayload = {
  digestRunId: string;
  discoveryRunId: string;
  recipientEmail: string;
  opportunities: Opportunity[];
  attemptId: string;
  registry: DigestEmailRenderInput["registry"];
};

export type DigestFailureClass =
  | "oauth_exchange_failed"
  | "provider_rejected"
  | "provider_ambiguous"
  | "network_timeout"
  | "connection_interrupted"
  | "configuration";

export type DigestSendResult =
  | { ok: true; providerMessageId?: string; simulated?: boolean }
  | { ok: false; error: string; quarantine?: boolean; failureClass?: DigestFailureClass };

export type DigestTransportMode = "disabled" | "dry-run" | "simulated" | "gmail";

export interface DigestDeliveryTransport {
  send(payload: DigestDeliveryPayload): Promise<DigestSendResult>;
  label(): string;
  mode(): DigestTransportMode;
  mutatesLedger(): boolean;
}

export function base64UrlUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function rfc822Message(input: { from: string; to: string; subject: string; html: string; text: string }): string {
  const boundary = "rfp-digest-" + Math.random().toString(36).slice(2);
  return [
    `From: ${input.from}`,
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    input.text,
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "",
    input.html,
    "",
    `--${boundary}--`,
  ].join("\r\n");
}

const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

async function exchangeMachineTokenScopes(config: RegistryConfig): Promise<{ token: string | null; scopes: string[] }> {
  if (!config.machineRefreshToken) return { token: null, scopes: [] };
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.secret,
    refresh_token: config.machineRefreshToken,
    grant_type: "refresh_token",
  });
  const result = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!result.ok) return { token: null, scopes: [] };
  const tokens = (await result.json()) as { access_token?: string; scope?: string };
  return {
    token: tokens.access_token ?? null,
    scopes: (tokens.scope || "").split(" ").filter(Boolean),
  };
}

export async function machineGmailSendScopeReady(config: RegistryConfig): Promise<boolean> {
  const { token, scopes } = await exchangeMachineTokenScopes(config);
  return Boolean(token && scopes.includes(GMAIL_SEND_SCOPE));
}

export function resolveDigestTransportMode(config: RegistryConfig, env: unknown): DigestTransportMode {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  const get = (k: string) =>
    typeof bindings[k] === "string" ? String(bindings[k]) : typeof process !== "undefined" ? process.env[k] || "" : "";
  if (get("RFP_DIGEST_TRANSPORT") === "simulated") return "simulated";
  if (get("RFP_DIGEST_DELIVERY_DRY_RUN") === "true") return "dry-run";
  if (get("RFP_DIGEST_TRANSPORT") === "gmail" && get("RFP_DIGEST_TEST_GMAIL_AUTHORIZED") === "true") {
    return "gmail";
  }
  if (!config.digestDeliveryEnabled) return "disabled";
  return "gmail";
}

export function createDigestDeliveryTransport(config: RegistryConfig, env: unknown = process.env): DigestDeliveryTransport {
  const mode = resolveDigestTransportMode(config, env);
  return {
    label: () => mode,
    mode: () => mode,
    mutatesLedger: () => mode === "gmail",
    async send(payload) {
      if (mode === "disabled") {
        return { ok: false, error: "Digest delivery disabled", failureClass: "configuration" };
      }
      if (mode === "dry-run") {
        return { ok: false, error: "Dry-run transport does not deliver email", failureClass: "configuration" };
      }
      const rendered = renderDigestEmailHtml({
        config,
        registry: payload.registry,
        opportunities: payload.opportunities,
        digestRunId: payload.digestRunId,
        discoveryRunId: payload.discoveryRunId,
        recipientEmail: payload.recipientEmail,
      });
      if (mode === "simulated") {
        void rendered;
        return { ok: true, providerMessageId: `sim-${payload.attemptId}`, simulated: true };
      }
      if (!config.digestFromEmail) {
        return { ok: false, error: "Digest delivery enabled but RFP_DIGEST_FROM_EMAIL missing", failureClass: "configuration" };
      }
      const scoped = await exchangeMachineTokenScopes(config);
      if (!scoped.token) {
        return {
          ok: false,
          error: "Machine OAuth token exchange failed",
          failureClass: "oauth_exchange_failed",
        };
      }
      if (!scoped.scopes.includes(GMAIL_SEND_SCOPE)) {
        return {
          ok: false,
          error: "Machine refresh token missing required Gmail send scope (gmail.send)",
          failureClass: "configuration",
        };
      }
      const raw = rfc822Message({
        from: config.digestFromEmail,
        to: payload.recipientEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
      let response: Response;
      try {
        response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${scoped.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ raw: base64UrlUtf8(raw) }),
        });
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "network_error";
        const timeout = /abort|timeout/i.test(message);
        return {
          ok: false,
          error: timeout ? "Gmail send network timeout" : "Gmail send connection interrupted",
          quarantine: true,
          failureClass: timeout ? "network_timeout" : "connection_interrupted",
        };
      }
      if (!response.ok) {
        const status = response.status;
        const clientRejection = status >= 400 && status < 500 && status !== 429;
        return {
          ok: false,
          error: clientRejection ? `Gmail send rejected (${status})` : `Gmail send ambiguous (${status})`,
          quarantine: !clientRejection,
          failureClass: clientRejection ? "provider_rejected" : "provider_ambiguous",
        };
      }
      const body = (await response.json()) as { id?: string };
      return body.id ? { ok: true, providerMessageId: body.id } : { ok: true };
    },
  };
}

export async function previewDigestEmail(
  config: RegistryConfig,
  input: Omit<DigestEmailRenderInput, "config">,
): Promise<{ subject: string; html: string; text: string }> {
  return renderDigestEmailHtml({ ...input, config });
}