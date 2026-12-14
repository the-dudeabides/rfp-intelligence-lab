import { afterEach, describe, expect, it, vi } from "vitest";
import {
  acceptanceIsolationViolation,
  CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID,
  registryParityWithCanonical,
} from "@/lib/acceptance-infrastructure.server";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import { guardCoordinatorOrIntakeBearer, type RegistryConfig } from "@/lib/registry-config.server";
import { base64UrlUtf8, rfc822Message } from "@/lib/digest-delivery-transport.server";
import { runSyntheticDigestDeliveryGmailTest } from "@/lib/digest-delivery-coordinator.server";
import { intakeHeaders } from "@/lib/coordination-contract";
import { intakePayloadDigest } from "@/lib/discovery-intake";

import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";

const origin = TEST_APPLICATION_ORIGIN;
const intakeSecret = "intake-secret-1234567890";
const coordinatorSecret = "coord-secret-123456789012";

const baseEnv = hostingTestEnv({
  RFP_DISCOVERY_INTAKE_SECRET: intakeSecret,
  RFP_COORDINATOR_SECRET: coordinatorSecret,
  RFP_REGISTRY_REFRESH_TOKEN: "refresh-token",
  RFP_WRITER_AUTHORITY_MODE: "memory",
  RFP_WRITER_AUTHORITY_ALLOW_MEMORY: "true",
});

const baseConfig = {
  origin,
  clientId: "test",
  secret: "secret",
  sheet: "acceptance-fixture-sheet",
  redirect: origin + "/api/auth/google/callback",
  allowed: ["josh@example.com"],
  digestRecipients: ["josh@example.com"],
  writeEnabled: false,
  writerMode: "paused",
  intakeSecret,
  coordinatorSecret,
  machineRefreshToken: "refresh",
  digestDeliveryEnabled: false,
  digestFromEmail: "sender@example.com",
  digestTestRecipient: "josh@example.com",
  digestTestSendAuthorized: false,
  digestTestGmailAuthorized: false,
  discoveryStagingSheet: "",
} satisfies RegistryConfig;

const insertPayload = {
  schemaVersion: 1 as const,
  discoveryRunId: "RFP-RUN-ACTIVATION-01",
  requestId: "req-act-01a-001",
  submittedAt: "2026-12-12T12:00:00Z",
  kind: "zero_run" as const,
  bundle: { row: ["RFP-RUN-ACTIVATION-01", "2026-12-12", "LAB-US-01 v0.2", 0, "Acceptance"] },
};

function auth(secret: string) {
  return { authorization: "Bearer " + secret, origin };
}

afterEach(() => vi.unstubAllGlobals());

describe("RFP-ACTIVATION-01A guarded acceptance", () => {
  it("blocks acceptance mode against canonical production registry", () => {
    const violation = acceptanceIsolationViolation(
      { RFP_ACCEPTANCE_MODE: "true" },
      { ...baseConfig, sheet: CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID },
    );
    expect(violation).toContain("canonical production");
    expect(
      acceptanceIsolationViolation({ RFP_ACCEPTANCE_MODE: "true" }, { ...baseConfig, writeEnabled: true }),
    ).toContain("WRITEBACK");
  });

  it("ACT-01A-01 discovery runner reads receipts with intake bearer only", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("Mutation%20receipts")) {
          return Response.json({
            values: [
              ["Principal", "Request ID", "Payload digest", "Outcome status", "Outcome reason", "Recorded at"],
              ["coordinator", "req-act-01a-001", "digest", "COMMITTED", "", "2026-12-12T12:01:00Z"],
            ],
          });
        }
        if (String(url).includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        return Response.json({ values: [] });
      }),
    );
    const res = await recoveryGateway(
      new Request(
        `${origin}/api/mutation/receipt?principal=coordinator&requestId=req-act-01a-001`,
        { headers: auth(intakeSecret) },
      ),
      baseEnv,
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { status?: string };
    expect(body.status).toBe("COMMITTED");
  });

  it("ACT-01A-02 coordinator bearer still accepted on receipt route", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        return Response.json({
          values: [
            ["Principal", "Request ID", "Payload digest", "Outcome status", "Outcome reason", "Recorded at"],
            ["coordinator", "req-act-01a-001", "digest", "NOOP", "", "2026-12-12T12:01:00Z"],
          ],
        });
      }),
    );
    const res = await recoveryGateway(
      new Request(
        `${origin}/api/mutation/receipt?principal=coordinator&requestId=req-act-01a-001`,
        { headers: auth(coordinatorSecret) },
      ),
      baseEnv,
    );
    expect(res?.status).toBe(200);
  });

  it("ACT-01A-03 wrong bearer rejected when both secrets configured", () => {
    const req = new Request(`${origin}/api/mutation/receipt?principal=coordinator&requestId=req-act-01a-001`, {
      headers: { authorization: "Bearer wrong-secret-1234567890123456" },
    });
    const guard = guardCoordinatorOrIntakeBearer(req, baseConfig);
    expect(guard.ok).toBe(false);
  });

  it("ACT-01A-04 duplicate HTTP intake returns DUPLICATE without append", async () => {
    const intakeId = `${insertPayload.discoveryRunId}:${insertPayload.requestId}`;
    const intakeHeader = [...intakeHeaders];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("Discovery%20intake") && u.includes("values") && !u.includes(":append")) {
          const digest = intakePayloadDigest(insertPayload);
          return Response.json({
            values: [
              intakeHeader,
              [
                intakeId,
                insertPayload.discoveryRunId,
                insertPayload.requestId,
                insertPayload.submittedAt,
                insertPayload.kind,
                JSON.stringify({ digest, command: {} }),
                "PENDING",
              ],
            ],
          });
        }
        if (u.includes(":append")) throw new Error("append should not run for duplicate intake");
        return Response.json({ values: [] });
      }),
    );
    const res = await recoveryGateway(
      new Request(`${origin}/api/discovery/intake`, {
        method: "POST",
        headers: { ...auth(intakeSecret), "content-type": "application/json" },
        body: JSON.stringify(insertPayload),
      }),
      baseEnv,
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { status?: string; existingQueueStatus?: string };
    expect(body.status).toBe("DUPLICATE");
    expect(body.existingQueueStatus).toBe("PENDING");
  });

  it("ACT-01A-05 discovery runtime auth diagnostic requires intake secret", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true, administrative_pause: true })));
    const denied = await recoveryGateway(
      new Request(`${origin}/api/discovery/runtime-auth-diagnostic`, { headers: auth(coordinatorSecret) }),
      { ...baseEnv, RFP_WRITER_AUTHORITY_MODE: "supabase", RFP_SUPABASE_URL: "https://x.supabase.co", RFP_SUPABASE_SERVICE_ROLE_KEY: "k" },
    );
    expect(denied?.status).toBe(401);
    const ok = await recoveryGateway(
      new Request(`${origin}/api/discovery/runtime-auth-diagnostic`, { headers: auth(intakeSecret) }),
      { ...baseEnv, RFP_WRITER_AUTHORITY_MODE: "supabase", RFP_SUPABASE_URL: "https://x.supabase.co", RFP_SUPABASE_SERVICE_ROLE_KEY: "k" },
    );
    expect(ok?.status).toBe(200);
    const body = (await ok?.json()) as { discoveryRunner?: { coordinatorPrivilegeRequired?: boolean } };
    expect(body.discoveryRunner?.coordinatorPrivilegeRequired).toBe(false);
  });

  it("ACT-01A-06 UTF-8 Gmail MIME encoding round-trip", () => {
    const raw = rfc822Message({
      from: "sender@example.com",
      to: "josh@example.com",
      subject: "RFP digest — café naïve",
      html: "<p>Issuer: Société générale — bid № 42</p>",
      text: "Société générale",
    });
    expect(raw).toContain("charset=UTF-8");
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(base64UrlUtf8(raw).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
    expect(decoded).toContain("café naïve");
    expect(decoded).toContain("Société");
  });

  it("ACT-01A-07 Gmail test path blocked unless doubly authorized", async () => {
    const blocked = await recoveryGateway(
      new Request(`${origin}/api/digest/deliver-test/gmail`, { method: "POST", headers: auth(coordinatorSecret) }),
      baseEnv,
    );
    expect(blocked?.status).toBe(403);
    const coordinatorBlocked = await runSyntheticDigestDeliveryGmailTest(
      { ...baseConfig, digestTestGmailAuthorized: true, digestDeliveryEnabled: true },
      () => Date.now(),
      { syntheticGmailIdempotencyKey: "idem-act01a-07" },
    );
    expect(coordinatorBlocked.blocked).toBe(true);
  });

  it("ACT-01A-08 registry parity helper distinguishes canonical id", () => {
    expect(registryParityWithCanonical({ ...baseConfig, sheet: CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID })).toBe(
      true,
    );
    expect(registryParityWithCanonical(baseConfig)).toBe(false);
  });
});