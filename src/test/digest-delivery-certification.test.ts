import { afterEach, describe, expect, it, vi } from "vitest";
import {
  runDigestDeliveryCoordinator,
  runSyntheticDigestDeliveryTest,
} from "@/lib/digest-delivery-coordinator.server";
import { createMemoryDigestDeliveryAuthorityStore } from "@/lib/digest-delivery-authority.server";
import { runWriterSafetyPreflight } from "@/lib/writer-safety-preflight.server";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import type { RegistryConfig } from "@/lib/registry-config.server";
import { registryHeaders } from "@/lib/registry-integrity";

import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";

const origin = TEST_APPLICATION_ORIGIN;
const coordinatorSecret = "coord-secret-1234567890123456";

const baseConfig = {
  origin,
  clientId: "test",
  secret: "secret",
  sheet: "fixture",
  redirect: origin + "/api/auth/google/callback",
  allowed: ["josh.hirsch@gmail.com"],
  digestRecipients: ["josh.hirsch@gmail.com"],
  writeEnabled: true,
  writerMode: "intelligence",
  intakeSecret: "intake-secret-1234567890",
  coordinatorSecret,
  machineRefreshToken: "refresh",
  digestDeliveryEnabled: true,
  digestFromEmail: "rupert.janesko@gmail.com",
  digestTestRecipient: "josh.hirsch@gmail.com",
  digestTestSendAuthorized: true,
  digestTestGmailAuthorized: false,
  discoveryStagingSheet: "",
} satisfies RegistryConfig;

afterEach(() => vi.unstubAllGlobals());

describe("RFP-DIGEST certification (local)", () => {
  it("memory authority rejects duplicate claim after authoritative SENT", async () => {
    const authority = createMemoryDigestDeliveryAuthorityStore();
    const now = Date.now();
    const first = await authority.claim({
      attemptId: "A-SENT",
      digestRunId: "RUN",
      discoveryRunId: "RUN",
      recipientEmail: "josh@example.com",
      opportunityIds: ["RFP-1"],
      workerOwner: "test",
      now,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await authority.transition({
      attemptId: "A-SENT",
      fence: first.fence,
      fromStatus: "CLAIMED",
      toStatus: "SENDING",
      now: now + 1,
    });
    await authority.transition({
      attemptId: "A-SENT",
      fence: first.fence,
      fromStatus: "SENDING",
      toStatus: "SENT",
      providerMessageId: "sim-msg",
      now: now + 2,
    });
    const second = await authority.claim({
      attemptId: "A-REPLAY",
      digestRunId: "RUN",
      discoveryRunId: "RUN",
      recipientEmail: "josh@example.com",
      opportunityIds: ["RFP-1"],
      workerOwner: "test",
      now: now + 3,
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.alreadyDelivered).toBe(true);
  });

  it("memory authority rejects concurrent duplicate claims", async () => {
    const authority = createMemoryDigestDeliveryAuthorityStore();
    const now = Date.now();
    const [a, b] = await Promise.all([
      authority.claim({
        attemptId: "A1",
        digestRunId: "RUN",
        discoveryRunId: "RUN",
        recipientEmail: "josh@example.com",
        opportunityIds: ["RFP-1"],
        workerOwner: "test",
        now,
      }),
      authority.claim({
        attemptId: "A2",
        digestRunId: "RUN",
        discoveryRunId: "RUN",
        recipientEmail: "josh@example.com",
        opportunityIds: ["RFP-1"],
        workerOwner: "test",
        now,
      }),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });

  it("synthetic deliver-test performs no Sheets reads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("sheets.googleapis.com")) throw new Error("synthetic test must not read Sheets");
        if (u.includes("rfp_writer_authority_readiness")) return Response.json({ ok: true, administrative_pause: false });
        return Response.json({});
      }),
    );
    const outcome = await runSyntheticDigestDeliveryTest(baseConfig, () => Date.now(), {
      env: {
        RFP_DIGEST_TRANSPORT: "simulated",
        RFP_WRITER_AUTHORITY_MODE: "memory",
        RFP_WRITER_AUTHORITY_ALLOW_MEMORY: "true",
        RFP_WRITER_MODE: "intelligence",
      },
      allowIsolatedMemoryAuthority: true,
    });
    expect(outcome.sent).toBe(1);
    expect(outcome.blocked).toBe(false);
  });

  it("deliver-test gateway route stays isolated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("sheets.googleapis.com")) throw new Error("deliver-test must not touch Sheets");
        if (String(url).includes("rfp_writer_authority_readiness")) return Response.json({ ok: true, administrative_pause: false });
        return Response.json({});
      }),
    );
    const res = await recoveryGateway(
      new Request(origin + "/api/digest/deliver-test", {
        method: "POST",
        headers: { authorization: "Bearer " + coordinatorSecret },
      }),
      hostingTestEnv({
        GOOGLE_CLIENT_SECRET: "secret",
        GOOGLE_ALLOWED_EMAILS: "josh.hirsch@gmail.com",
        RFP_COORDINATOR_SECRET: coordinatorSecret,
        RFP_DIGEST_TEST_RECIPIENT: "josh.hirsch@gmail.com",
        RFP_DIGEST_TEST_SEND_AUTHORIZED: "true",
        RFP_DIGEST_TRANSPORT: "simulated",
        RFP_DIGEST_FROM_EMAIL: "rupert.janesko@gmail.com",
        RFP_WRITER_AUTHORITY_MODE: "memory",
        RFP_WRITER_AUTHORITY_ALLOW_MEMORY: "true",
        RFP_WRITER_MODE: "intelligence",
      }),
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { synthetic?: boolean; sent?: number };
    expect(body.synthetic).toBe(true);
    expect(body.sent).toBe(1);
  });

  it("unknown administrative pause fails closed for production delivery preflight", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("rfp_writer_authority_readiness")) {
          return new Response("not found", { status: 404 });
        }
        if (String(url).includes("rfp_writer_authority_probe")) {
          return Response.json({ ok: true });
        }
        return Response.json({});
      }),
    );
    const result = await runWriterSafetyPreflight(
      {
        RFP_WRITER_AUTHORITY_MODE: "supabase",
        RFP_SUPABASE_URL: "https://example.supabase.co",
        RFP_SUPABASE_SERVICE_ROLE_KEY: "service",
        RFP_WRITER_MODE: "intelligence",
      },
      baseConfig,
      { requireOperationalSupabase: true, requireKnownAdministrativePause: true },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reasons.some((r) => r.includes("readiness RPC"))).toBe(true);
  });

  it("dry-run performs zero ledger mutation", async () => {
    const baseSnapshot = {
      opportunities: [[...registryHeaders.opportunities]],
      qualification: [[...registryHeaders.qualification]],
      evidence: [[...registryHeaders.evidence]],
      activity: [[...registryHeaders.activity]],
      runs: [[...registryHeaders.runs]],
      sources: [[...registryHeaders.sources]],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "tok" });
        if (u.includes("rfp_writer_authority_readiness")) return Response.json({ ok: true, administrative_pause: false });
        if (u.includes("values:batchGet")) {
          return Response.json({
            valueRanges: [
              { values: baseSnapshot.opportunities },
              { values: baseSnapshot.qualification },
              { values: baseSnapshot.runs },
              { values: baseSnapshot.sources },
              { values: baseSnapshot.activity },
              { values: baseSnapshot.evidence },
            ],
          });
        }
        if (u.includes("Digest%20ledger") && u.includes(":append")) throw new Error("dry-run ledger blocked");
        if (u.includes("rfp_digest_delivery_claim")) throw new Error("dry-run must not claim");
        return Response.json({ values: [] });
      }),
    );
    const outcome = await runDigestDeliveryCoordinator(baseConfig, () => Date.now(), {
      env: {
        RFP_DIGEST_DELIVERY_DRY_RUN: "true",
        RFP_WRITER_AUTHORITY_MODE: "supabase",
        RFP_SUPABASE_URL: "https://example.supabase.co",
        RFP_SUPABASE_SERVICE_ROLE_KEY: "service",
        RFP_WRITER_MODE: "intelligence",
      },
    });
    expect(outcome.sent).toBe(0);
    expect(outcome.transport).toBe("dry-run");
  });

  it("disabled delivery performs zero mutation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("sheets.googleapis.com")) throw new Error("disabled must not call sheets");
        return Response.json({});
      }),
    );
    const outcome = await runDigestDeliveryCoordinator(
      { ...baseConfig, digestDeliveryEnabled: false },
      () => Date.now(),
      { env: { RFP_WRITER_MODE: "intelligence" } },
    );
    expect(outcome.blocked).toBe(true);
    expect(outcome.attempted).toBe(0);
  });
});