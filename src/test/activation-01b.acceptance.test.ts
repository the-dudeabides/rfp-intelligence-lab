import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMemoryDiscoveryIntakeAuthorityStore,
  resetMemoryDiscoveryIntakeAuthorityForTests,
} from "@/lib/discovery-intake-authority.server";
import {
  createMemoryDigestDeliveryAuthorityStore,
  resetMemoryDigestDeliveryAuthorityForTests,
} from "@/lib/digest-delivery-authority.server";
import { transactionalQueueDiscoveryIntake } from "@/lib/discovery-intake-transaction.server";
import { runSyntheticDigestDeliveryGmailTest } from "@/lib/digest-delivery-coordinator.server";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import { intakeHeaders } from "@/lib/coordination-contract";
import {
  acceptanceIsolationViolation,
  CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID,
  registryParityWithCanonical,
} from "@/lib/acceptance-infrastructure.server";
import { guardCoordinatorOrIntakeBearer, type RegistryConfig } from "@/lib/registry-config.server";
import { intakePayloadDigest } from "@/lib/discovery-intake";

import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";

const origin = TEST_APPLICATION_ORIGIN;
const intakeSecret = "intake-secret-1234567890";
const coordinatorSecret = "coord-secret-123456789012";

const memoryAuthorityEnv = hostingTestEnv({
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
  digestTestGmailAuthorized: true,
  discoveryStagingSheet: "acceptance-staging-workbook",
} satisfies RegistryConfig;

const insertPayload = {
  schemaVersion: 1 as const,
  discoveryRunId: "RFP-RUN-ACTIVATION-01B",
  requestId: "req-act-01b-001",
  submittedAt: "2026-12-12T12:00:00Z",
  kind: "zero_run" as const,
  bundle: { row: ["RFP-RUN-ACTIVATION-01B", "2026-12-12", "LAB-US-01 v0.2", 0, "Acceptance"] },
};

function auth(secret: string) {
  return { authorization: "Bearer " + secret, origin };
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetMemoryDiscoveryIntakeAuthorityForTests();
  resetMemoryDigestDeliveryAuthorityForTests();
});

describe("RFP-ACTIVATION-01B transactional intake and delivery", () => {
  it("ACT-01B-01 memory intake authority rejects concurrent identical claims", async () => {
    const authority = createMemoryDiscoveryIntakeAuthorityStore();
    const now = Date.now();
    const base = {
      discoveryRunId: "RFP-RUN-CONC",
      requestId: "req-conc-001",
      payloadDigest: "digest-a",
      workerOwner: "test",
    };
    const [a, b] = await Promise.all([
      authority.claim({ ...base, now }),
      authority.claim({ ...base, now }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect([a, b].filter((r) => !r.replayed)).toHaveLength(1);
    expect([a, b].filter((r) => r.replayed)).toHaveLength(1);
  });

  it("ACT-01B-02 conflicting payload digest rejected", async () => {
    const authority = createMemoryDiscoveryIntakeAuthorityStore();
    const now = Date.now();
    const first = await authority.claim({
      discoveryRunId: "RFP-RUN-CF",
      requestId: "req-cf-001",
      payloadDigest: "digest-one",
      workerOwner: "test",
      now,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await authority.transition({
      intakeId: first.intakeId,
      fence: first.fence,
      fromStatus: "CLAIMED",
      toStatus: "SHEETS_QUEUED",
      queueStatus: "PENDING",
      now: now + 1,
    });
    const conflict = await authority.claim({
      discoveryRunId: "RFP-RUN-CF",
      requestId: "req-cf-001",
      payloadDigest: "digest-two",
      workerOwner: "test",
      now: now + 2,
    });
    expect(conflict.ok).toBe(false);
    if (conflict.ok) return;
    expect(conflict.conflict).toBe(true);
  });

  it("ACT-01B-03 intake replay after completion without Sheets append", async () => {
    const intakeId = `${insertPayload.discoveryRunId}:${insertPayload.requestId}`;
    const digest = intakePayloadDigest(insertPayload);
    const payloadJson = JSON.stringify({ digest });
    let appendCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("Discovery%20intake") && u.includes("values") && !u.includes(":append")) {
          return Response.json({ values: [intakeHeaders, ...(appendCalls > 0 ? [[intakeId, insertPayload.discoveryRunId, insertPayload.requestId, "", "", "", "PENDING"]] : [])] });
        }
        if (u.includes(":append")) {
          appendCalls++;
          return Response.json({});
        }
        return Response.json({ values: [] });
      }),
    );
    const env = memoryAuthorityEnv;
    const meta = {
      discoveryRunId: insertPayload.discoveryRunId,
      requestId: insertPayload.requestId,
      submittedAt: insertPayload.submittedAt,
      kind: insertPayload.kind,
    };
    const first = await transactionalQueueDiscoveryIntake(configSafe(), env, intakeId, payloadJson, digest, meta, {
      allowIsolatedMemoryAuthority: true,
    });
    expect(first.status).toBe("queued");
    const second = await transactionalQueueDiscoveryIntake(configSafe(), env, intakeId, payloadJson, digest, meta, {
      allowIsolatedMemoryAuthority: true,
    });
    expect(second.status).toBe("duplicate");
    expect(appendCalls).toBe(1);
  });

  it("ACT-01B-04 HTTP intake returns 409 on digest conflict", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        return Response.json({ values: [intakeHeaders] });
      }),
    );
    const first = await recoveryGateway(
      new Request(`${origin}/api/discovery/intake`, {
        method: "POST",
        headers: { ...auth(intakeSecret), "content-type": "application/json" },
        body: JSON.stringify(insertPayload),
      }),
      memoryAuthorityEnv,
    );
    expect(first?.status).toBe(200);
    const conflict = await recoveryGateway(
      new Request(`${origin}/api/discovery/intake`, {
        method: "POST",
        headers: { ...auth(intakeSecret), "content-type": "application/json" },
        body: JSON.stringify({
          ...insertPayload,
          bundle: { row: ["RFP-RUN-ACTIVATION-01B", "2026-12-12", "LAB-US-01 v0.2", 1, "Conflict"] },
        }),
      }),
      memoryAuthorityEnv,
    );
    expect(conflict?.status).toBe(409);
  });

  it("ACT-01B-05 intake fails closed without transactional authority", async () => {
    const res = await recoveryGateway(
      new Request(`${origin}/api/discovery/intake`, {
        method: "POST",
        headers: { ...auth(intakeSecret), "content-type": "application/json" },
        body: JSON.stringify(insertPayload),
      }),
      hostingTestEnv({ RFP_DISCOVERY_INTAKE_SECRET: intakeSecret }),
    );
    expect(res?.status).toBe(503);
  });

  it("ACT-01B-06 concurrent synthetic Gmail claims: one send attempt", async () => {
    const authority = createMemoryDigestDeliveryAuthorityStore();
    const now = Date.now();
    const base = {
      digestRunId: "SYNTH-GMAIL:CERT-01",
      discoveryRunId: "CERT-01",
      recipientEmail: "josh@example.com",
      opportunityIds: ["RFP-SYN-1"],
      workerOwner: "cert",
    };
    const [a, b] = await Promise.all([
      authority.claim({ ...base, attemptId: "idem-key-001", now }),
      authority.claim({ ...base, attemptId: "idem-key-002", now }),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });

  it("ACT-01B-07 synthetic Gmail certification replay returns receipt", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const key = "idem-replay-01";
    const env = {
      ...memoryAuthorityEnv,
      RFP_DIGEST_TEST_GMAIL_AUTHORIZED: "true",
    };
    const first = await runSyntheticDigestDeliveryGmailTest(baseConfig, () => Date.now(), {
      env,
      allowIsolatedMemoryAuthority: true,
      syntheticGmailCertificationRunId: "CERT-REPLAY",
      syntheticGmailIdempotencyKey: key,
    });
    expect(first.sent).toBe(1);
    expect(first.syntheticGmail?.providerMessageId).toBeTruthy();
    const second = await runSyntheticDigestDeliveryGmailTest(baseConfig, () => Date.now(), {
      env,
      allowIsolatedMemoryAuthority: true,
      syntheticGmailCertificationRunId: "CERT-REPLAY",
      syntheticGmailIdempotencyKey: key,
    });
    expect(second.syntheticGmail?.replayed).toBe(true);
    expect(second.sent).toBe(1);
    expect(second.attempted).toBe(0);
  });

  it("ACT-01B-08 synthetic Gmail ambiguous outcome quarantines attempt", async () => {
    const authority = createMemoryDigestDeliveryAuthorityStore();
    const now = Date.now();
    const claim = await authority.claim({
      attemptId: "idem-quarantine",
      digestRunId: "SYNTH-GMAIL:Q",
      discoveryRunId: "Q",
      recipientEmail: "josh@example.com",
      opportunityIds: ["RFP-1"],
      workerOwner: "cert",
      now,
    });
    expect(claim.ok).toBe(true);
    if (!claim.ok) return;
    await authority.transition({
      attemptId: "idem-quarantine",
      fence: claim.fence,
      fromStatus: "CLAIMED",
      toStatus: "SENDING",
      now: now + 1,
    });
    const quarantined = await authority.transition({
      attemptId: "idem-quarantine",
      fence: claim.fence,
      fromStatus: "SENDING",
      toStatus: "QUARANTINED",
      failureClass: "network_timeout",
      detail: "ambiguous",
      now: now + 2,
    });
    expect(quarantined.ok).toBe(true);
    const retry = await authority.claim({
      attemptId: "idem-quarantine-2",
      digestRunId: "SYNTH-GMAIL:Q",
      discoveryRunId: "Q",
      recipientEmail: "josh@example.com",
      opportunityIds: ["RFP-1"],
      workerOwner: "cert",
      now: now + 3,
    });
    expect(retry.ok).toBe(false);
  });

  it("ACT-01B-09 administrative pause blocks intake claim", async () => {
    const authority = createMemoryDiscoveryIntakeAuthorityStore({ administrativePause: () => true });
    const result = await authority.claim({
      discoveryRunId: "RFP-RUN-PAUSE",
      requestId: "req-pause-001",
      payloadDigest: "d",
      workerOwner: "test",
      now: Date.now(),
    });
    expect(result.ok).toBe(false);
  });

  it("ACT-01B-10 credential privilege separation intact", () => {
    const req = new Request(`${origin}/api/mutation/receipt?principal=coordinator&requestId=req-act-01b-001`, {
      headers: { authorization: "Bearer wrong-secret-1234567890123456" },
    });
    expect(guardCoordinatorOrIntakeBearer(req, baseConfig).ok).toBe(false);
  });

  it("ACT-01B-11 production registry isolation helper", () => {
    expect(registryParityWithCanonical({ ...baseConfig, sheet: CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID })).toBe(true);
    expect(
      acceptanceIsolationViolation({ RFP_ACCEPTANCE_MODE: "true" }, { ...baseConfig, digestDeliveryEnabled: true }),
    ).toContain("DIGEST");
  });
});

function configSafe(): RegistryConfig {
  return baseConfig;
}