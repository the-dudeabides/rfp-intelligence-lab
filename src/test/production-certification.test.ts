import { afterEach, describe, expect, it, vi } from "vitest";
import { runIngestionCoordinator } from "@/lib/ingestion-coordinator.server";
import { activeSendingConflict, runDigestDeliveryCoordinator } from "@/lib/digest-delivery-coordinator.server";
import { runWriterSafetyPreflight } from "@/lib/writer-safety-preflight.server";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import { renderDigestEmailHtml, SYNTHETIC_DIGEST_OPPORTUNITIES } from "@/lib/digest-email-html.server";
import { digestRecipientEmails } from "@/lib/registry-config.server";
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
  digestRecipients: ["josh.hirsch@gmail.com", "darian@helpingpeoplehelp.com"],
  writeEnabled: true,
  writerMode: "intelligence",
  intakeSecret: "intake-secret-1234567890",
  coordinatorSecret,
  machineRefreshToken: "",
  digestDeliveryEnabled: false,
  digestFromEmail: "rupert.janesko@gmail.com",
  digestTestRecipient: "josh.hirsch@gmail.com",
  digestTestSendAuthorized: false,
  digestTestGmailAuthorized: false,
  discoveryStagingSheet: "",
} satisfies RegistryConfig;

const baseSnapshot = {
  opportunities: [[...registryHeaders.opportunities]],
  qualification: [[...registryHeaders.qualification]],
  evidence: [[...registryHeaders.evidence]],
  activity: [[...registryHeaders.activity]],
  runs: [[...registryHeaders.runs]],
  sources: [[...registryHeaders.sources]],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function baseEnvLike(): Record<string, string> {
  return hostingTestEnv({
    GOOGLE_CLIENT_SECRET: "secret",
    GOOGLE_ALLOWED_EMAILS: "josh.hirsch@gmail.com",
    RFP_COORDINATOR_SECRET: coordinatorSecret,
  });
}

describe("RFP production certification regressions", () => {
  it("denies hosted memory fallback for coordinator preflight", async () => {
    const result = await runWriterSafetyPreflight(
      {
        RFP_WRITER_AUTHORITY_MODE: "memory",
        RFP_WRITER_AUTHORITY_ALLOW_MEMORY: "true",
        RFP_WRITER_MODE: "intelligence",
        RFP_ENABLE_WRITEBACK: "true",
      },
      { ...baseConfig, writerMode: "intelligence" },
      { requireOperationalSupabase: true, requireWriteback: true },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reasons).toContain("Hosted memory writer authority denied");
  });

  it("denies missing authority mode", async () => {
    const result = await runWriterSafetyPreflight(
      { RFP_WRITER_MODE: "intelligence", RFP_ENABLE_WRITEBACK: "true" },
      baseConfig,
      { requireOperationalSupabase: true, requireWriteback: true },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reasons.some((r) => r.includes("RFP_WRITER_AUTHORITY_MODE"))).toBe(true);
  });

  it("denies failed Supabase probe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("rfp_writer_authority")) {
          return Response.json({ ok: false, reason: "writer_state_row_missing" });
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
        RFP_ENABLE_WRITEBACK: "true",
      },
      baseConfig,
      { requireOperationalSupabase: true, requireWriteback: true },
    );
    expect(result.ok).toBe(false);
  });

  it("denies missing writer mode and disabled writeback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ ok: true, administrative_pause: false })),
    );
    const paused = await runWriterSafetyPreflight(
      {
        RFP_WRITER_AUTHORITY_MODE: "supabase",
        RFP_SUPABASE_URL: "https://example.supabase.co",
        RFP_SUPABASE_SERVICE_ROLE_KEY: "service",
        RFP_WRITER_MODE: "paused",
        RFP_ENABLE_WRITEBACK: "true",
      },
      { ...baseConfig, writerMode: "paused" },
      { requireWriteback: true, requireOperationalSupabase: false },
    );
    expect(paused.ok).toBe(false);

    const writeback = await runWriterSafetyPreflight(
      {
        RFP_WRITER_AUTHORITY_MODE: "supabase",
        RFP_SUPABASE_URL: "https://example.supabase.co",
        RFP_SUPABASE_SERVICE_ROLE_KEY: "service",
        RFP_WRITER_MODE: "intelligence",
        RFP_ENABLE_WRITEBACK: "false",
      },
      baseConfig,
      { requireWriteback: true, requireOperationalSupabase: false },
    );
    expect(writeback.ok).toBe(false);
  });

  it("coordinator blocks before writer coordination side effects when authority not production-ready", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "tok" });
        if (String(url).includes("values:batchGet")) {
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
        if (String(url).includes("Writer%20coordination")) throw new Error("writer coordination must not be written");
        return Response.json({ values: [] });
      }),
    );
    const outcome = await runIngestionCoordinator(
      { ...baseConfig, machineRefreshToken: "refresh" },
      () => Date.now(),
      {
        RFP_WRITER_AUTHORITY_MODE: "memory",
        RFP_WRITER_AUTHORITY_ALLOW_MEMORY: "true",
        RFP_WRITER_MODE: "intelligence",
        RFP_ENABLE_WRITEBACK: "true",
      },
    );
    expect(outcome.blocked).toBe(true);
    expect(outcome.processed).toBe(0);
  });

  it("rejects unauthorized diagnostic access", async () => {
    const res = await recoveryGateway(new Request(origin + "/api/coordinator/runtime-auth-diagnostic"), {
      ...baseEnvLike(),
    });
    expect(res?.status).toBe(401);
  });

  it("diagnostic contains no secret values and performs no mutations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("rfp_writer_authority_readiness")) {
          return Response.json({ ok: true, administrative_pause: true });
        }
        return Response.json({});
      }),
    );
    const env = hostingTestEnv({
      GOOGLE_CLIENT_ID: "x",
      GOOGLE_CLIENT_SECRET: "y",
      RFP_COORDINATOR_SECRET: coordinatorSecret,
      RFP_WRITER_AUTHORITY_MODE: "supabase",
      RFP_SUPABASE_URL: "https://example.supabase.co",
      RFP_SUPABASE_SERVICE_ROLE_KEY: "hidden-service-key",
      GOOGLE_ALLOWED_EMAILS: "josh.hirsch@gmail.com",
    });
    const res = await recoveryGateway(
      new Request(origin + "/api/coordinator/runtime-auth-diagnostic", {
        headers: { authorization: "Bearer " + coordinatorSecret },
      }),
      env,
    );
    expect(res?.status).toBe(200);
    const text = await res?.text();
    expect(text).not.toContain(coordinatorSecret);
    expect(text).not.toContain("hidden-service-key");
    const body = JSON.parse(text || "{}") as { safety?: { administrativePause?: boolean } };
    expect(body.safety?.administrativePause).toBe(true);
  });

  it("dry-run creates no SENT records", async () => {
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
        if (u.includes("Digest%20ledger") && u.includes(":append")) throw new Error("ledger append blocked in dry-run");
        return Response.json({ values: [] });
      }),
    );
    const outcome = await runDigestDeliveryCoordinator(
      { ...baseConfig, machineRefreshToken: "refresh", digestDeliveryEnabled: true },
      () => Date.now(),
      {
        env: {
          RFP_DIGEST_DELIVERY_DRY_RUN: "true",
          RFP_WRITER_AUTHORITY_MODE: "supabase",
          RFP_SUPABASE_URL: "https://example.supabase.co",
          RFP_SUPABASE_SERVICE_ROLE_KEY: "service",
          RFP_WRITER_MODE: "intelligence",
        },
      },
    );
    expect(outcome.sent).toBe(0);
    expect(outcome.transport).toBe("dry-run");
  });

  it("excludes concurrent delivery attempts when ledger shows SENDING", () => {
    const ledger = [
      { digestRunId: "RUN-1", opportunityId: "RFP-A", recipientEmail: "josh.hirsch@gmail.com", status: "SENDING" },
    ];
    expect(activeSendingConflict(ledger, "RUN-1", "josh.hirsch@gmail.com")).toBe(true);
    expect(activeSendingConflict(ledger, "RUN-1", "darian@helpingpeoplehelp.com")).toBe(false);
  });

  it("quarantines uncertain delivery ledger rows", () => {
    const ledger = [
      { digestRunId: "RUN-1", opportunityId: "RFP-A", recipientEmail: "josh.hirsch@gmail.com", status: "QUARANTINED" },
    ];
    expect(activeSendingConflict(ledger, "RUN-1", "josh.hirsch@gmail.com")).toBe(true);
  });

  it("isolates production digest recipients from OAuth allowlist", () => {
    const recipients = digestRecipientEmails({
      GOOGLE_ALLOWED_EMAILS: "someone-else@example.com",
    });
    expect(recipients).toEqual(["josh.hirsch@gmail.com", "darian@helpingpeoplehelp.com"]);
  });

  it("approved HTML digest regression includes actions and issuer fields", () => {
    const rendered = renderDigestEmailHtml({
      config: baseConfig,
      registry: {
        retrievedAt: new Date().toISOString(),
        opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
        qualification: [],
        runs: [],
        sources: [],
        writable: false,
        integrityIssues: [],
        writerMode: "manual",
        evidence: [],
        activity: [],
      },
      opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
      digestRunId: "SYN",
      discoveryRunId: "SYN",
      recipientEmail: "josh.hirsch@gmail.com",
    });
    expect(rendered.html).toContain("Auto-Pursue (not available)");
    expect(rendered.html).toContain("Engagement timeline:");
    expect(rendered.html).toContain("Decline");
    expect(rendered.html).toContain("Archive");
    expect(rendered.html).toContain("Synthetic Certification Issuer");
    expect(rendered.html).toContain("emailAction=pursue");
    expect(rendered.html).toContain("emailAction=decline");
    expect(rendered.html).toContain("emailAction=archive");
    expect(rendered.html).not.toContain("emailAction=shortlist");
  });
});