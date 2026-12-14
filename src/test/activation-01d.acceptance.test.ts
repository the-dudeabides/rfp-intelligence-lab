import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDiscoveryIntakeAuthorityStore,
  createMemoryDiscoveryIntakeAuthorityStore,
  resetMemoryDiscoveryIntakeAuthorityForTests,
} from "@/lib/discovery-intake-authority.server";
import { drainDiscoveryStagingQueue } from "@/lib/discovery-staging-queue.server";
import { intakePayloadDigest } from "@/lib/discovery-intake";
import {
  newDiscoveryIntakeWorkerOwner,
  payloadDigestFromRow,
  transactionalQueueDiscoveryIntake,
} from "@/lib/discovery-intake-transaction.server";
import { discoveryStagingQueueHeaders, intakeHeaders } from "@/lib/coordination-contract";
import type { RegistryConfig } from "@/lib/registry-config.server";
import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";

const origin = TEST_APPLICATION_ORIGIN;
const intakeSecret = "intake-secret-1234567890";
const coordinatorSecret = "coord-secret-123456789012";

/** Operational memory authority (not paused) — simulate must stay read-only anyway. */
const operationalAuthorityEnv = hostingTestEnv({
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
  discoveryStagingSheet: "acceptance-staging-workbook-id",
} satisfies RegistryConfig;

const insertPayload = {
  schemaVersion: 1 as const,
  discoveryRunId: "RFP-RUN-ACTIVATION-01D",
  requestId: "req-act-01d-001",
  submittedAt: "2026-12-12T12:00:00Z",
  kind: "zero_run" as const,
  bundle: { row: ["RFP-RUN-ACTIVATION-01D", "2026-12-12", "LAB-US-01 v0.2", 0, "Acceptance"] },
};

afterEach(() => {
  vi.unstubAllGlobals();
  resetMemoryDiscoveryIntakeAuthorityForTests();
});

describe("RFP-ACTIVATION-01D simulation safety and staging integrity", () => {
  it("ACT-01D-01 simulate drain is read-only under operational authority", async () => {
    let appendCalls = 0;
    let stagingPutCalls = 0;
    let intakeClaimRpcCalls = 0;
    resetMemoryDiscoveryIntakeAuthorityForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = String(url);
        const method = init?.method || "GET";
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("rfp_discovery_intake_claim")) {
          intakeClaimRpcCalls++;
          return Response.json({});
        }
        if (u.includes("acceptance-staging-workbook-id") && method === "PUT") {
          stagingPutCalls++;
          return Response.json({});
        }
        if (u.includes(":append")) {
          appendCalls++;
          return Response.json({});
        }
        if (u.includes("acceptance-staging-workbook-id")) {
          return Response.json({
            values: [
              discoveryStagingQueueHeaders,
              [
                1,
                "stage-row-01d",
                insertPayload.discoveryRunId,
                "req-stage-01d",
                intakePayloadDigest({ ...insertPayload, requestId: "req-stage-01d" }),
                insertPayload.submittedAt,
                insertPayload.kind,
                JSON.stringify({ ...insertPayload, requestId: "req-stage-01d" }),
                "chatgpt-run-evidence",
                "{}",
                insertPayload.submittedAt,
                "",
                "",
                "",
              ],
            ],
          });
        }
        if (u.includes("Discovery%20intake")) return Response.json({ values: [intakeHeaders] });
        return Response.json({ values: [] });
      }),
    );

    const drained = await drainDiscoveryStagingQueue(baseConfig, operationalAuthorityEnv, "simulate");
    expect(drained.ok).toBe(true);
    expect(drained.processed).toBe(1);
    expect(drained.queued).toBe(1);
    expect(drained.notes).toContain("stage-row-01d:WOULD_QUEUE");
    expect(appendCalls).toBe(0);
    expect(stagingPutCalls).toBe(0);
    expect(intakeClaimRpcCalls).toBe(0);

    const sharedAuthority = createDiscoveryIntakeAuthorityStore(operationalAuthorityEnv, "memory");
    const grantProbe = await sharedAuthority.claim({
      discoveryRunId: insertPayload.discoveryRunId,
      requestId: "req-stage-01d",
      payloadDigest: intakePayloadDigest({ ...insertPayload, requestId: "req-stage-01d" }),
      workerOwner: "post-simulate-probe",
      now: Date.now(),
    });
    expect(grantProbe.ok).toBe(true);
    if (grantProbe.ok) {
      expect(grantProbe.disposition).toBe("execution_grant");
    }
  });

  it("ACT-01D-02 exact digest reconciliation rejects substring and malformed payloads", () => {
    const digest = "sha-digest-exact";
    expect(payloadDigestFromRow(JSON.stringify({ digest, command: { kind: "zero_run", row: [] } }), digest)).toBe(
      true,
    );
    expect(
      payloadDigestFromRow(JSON.stringify({ digest, unrelated: digest, command: { kind: "x" } }), "other-digest"),
    ).toBe(false);
    expect(payloadDigestFromRow(JSON.stringify({ note: digest }), digest)).toBe(false);
    expect(payloadDigestFromRow("{ not json", digest)).toBe(false);
    expect(
      payloadDigestFromRow(JSON.stringify({ digest: "wrong", command: { kind: "zero_run" } }), digest),
    ).toBe(false);
    expect(payloadDigestFromRow(JSON.stringify({ digest, command: "not-object" }), digest)).toBe(false);
  });

  it("ACT-01D-03 substring digest in Sheets row quarantines on commit reconcile", async () => {
    const intakeId = `${insertPayload.discoveryRunId}:req-substring-digest`;
    const digest = intakePayloadDigest({ ...insertPayload, requestId: "req-substring-digest" });
    const payloadJson = JSON.stringify({ digest, command: { kind: "zero_run", row: insertPayload.bundle.row } });
  const trapPayload = JSON.stringify({
      note: `prefix-${digest}-suffix`,
      command: { kind: "zero_run", row: insertPayload.bundle.row },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("Discovery%20intake")) {
          return Response.json({
            values: [
              intakeHeaders,
              [intakeId, insertPayload.discoveryRunId, "req-substring-digest", "", "", trapPayload, "PENDING"],
            ],
          });
        }
        return Response.json({ values: [] });
      }),
    );
    const outcome = await transactionalQueueDiscoveryIntake(
      baseConfig,
      operationalAuthorityEnv,
      intakeId,
      payloadJson,
      digest,
      {
        discoveryRunId: insertPayload.discoveryRunId,
        requestId: "req-substring-digest",
        submittedAt: insertPayload.submittedAt,
        kind: insertPayload.kind,
      },
      { allowIsolatedMemoryAuthority: true },
    );
    expect(outcome.status).toBe("quarantined");
  });

  it("ACT-01D-04 exclusive worker identity and in_flight never masquerades as duplicate", async () => {
    const owners = new Set([newDiscoveryIntakeWorkerOwner(), newDiscoveryIntakeWorkerOwner()]);
    expect(owners.size).toBe(2);

    const authority = createMemoryDiscoveryIntakeAuthorityStore();
    const now = Date.now();
    const grant = await authority.claim({
      discoveryRunId: "RFP-RUN-INFLIGHT",
      requestId: "req-inflight",
      payloadDigest: "digest-if",
      workerOwner: "worker-holding",
      now,
    });
    expect(grant.ok).toBe(true);
    if (!grant.ok) return;
    await authority.transition({
      intakeId: grant.intakeId,
      fence: grant.fence,
      fromStatus: "CLAIMED",
      toStatus: "SHEETS_QUEUED",
      queueStatus: "PENDING",
      now: now + 1,
    });
    const intruder = await authority.claim({
      discoveryRunId: "RFP-RUN-INFLIGHT",
      requestId: "req-inflight",
      payloadDigest: "digest-if",
      workerOwner: "worker-intruder",
      now: now + 2,
    });
    expect(intruder.ok).toBe(false);
    if (intruder.ok) return;
    expect(intruder.inFlight).toBe(true);
    expect(intruder.disposition).toBe("in_flight");

    const digest = intakePayloadDigest({ ...insertPayload, requestId: "req-held-append" });
    const payloadJson = JSON.stringify({ digest, command: { kind: "zero_run", row: insertPayload.bundle.row } });
    const intakeId = `${insertPayload.discoveryRunId}:req-held-append`;
    let releaseAppend: () => void = () => {};
    const appendGate = new Promise<void>((resolve) => {
      releaseAppend = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("Discovery%20intake") && u.includes(":append")) {
          await appendGate;
          return Response.json({});
        }
        if (u.includes("Discovery%20intake")) return Response.json({ values: [intakeHeaders] });
        return Response.json({ values: [] });
      }),
    );
    const first = transactionalQueueDiscoveryIntake(
      baseConfig,
      operationalAuthorityEnv,
      intakeId,
      payloadJson,
      digest,
      {
        discoveryRunId: insertPayload.discoveryRunId,
        requestId: "req-held-append",
        submittedAt: insertPayload.submittedAt,
        kind: insertPayload.kind,
      },
      { allowIsolatedMemoryAuthority: true },
    );
    await new Promise((r) => setTimeout(r, 25));
    const second = await transactionalQueueDiscoveryIntake(
      baseConfig,
      operationalAuthorityEnv,
      intakeId,
      payloadJson,
      digest,
      {
        discoveryRunId: insertPayload.discoveryRunId,
        requestId: "req-held-append",
        submittedAt: insertPayload.submittedAt,
        kind: insertPayload.kind,
      },
      { allowIsolatedMemoryAuthority: true },
    );
    expect(second.status).toBe("blocked");
    expect(second.status).not.toBe("duplicate");
    releaseAppend();
    await first;
  });

  it("ACT-01D-05 transient unavailable outcomes leave staging row unacknowledged", async () => {
    let stagingPutCalls = 0;
    const commitEnv = hostingTestEnv({
      RFP_DISCOVERY_INTAKE_SECRET: intakeSecret,
      RFP_COORDINATOR_SECRET: coordinatorSecret,
      RFP_REGISTRY_REFRESH_TOKEN: "refresh-token",
      RFP_WRITER_AUTHORITY_MODE: "memory",
      RFP_DISCOVERY_STAGING_DRAIN_ENABLED: "true",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = String(url);
        const method = init?.method || "GET";
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("acceptance-staging-workbook-id") && method === "PUT") {
          stagingPutCalls++;
          return Response.json({});
        }
        if (u.includes("acceptance-staging-workbook-id")) {
          return Response.json({
            values: [
              discoveryStagingQueueHeaders,
              [
                1,
                "stage-unavailable",
                insertPayload.discoveryRunId,
                "req-unavail",
                intakePayloadDigest({ ...insertPayload, requestId: "req-unavail" }),
                insertPayload.submittedAt,
                insertPayload.kind,
                JSON.stringify({ ...insertPayload, requestId: "req-unavail" }),
                "",
                "{}",
                insertPayload.submittedAt,
                "",
                "",
                "",
              ],
            ],
          });
        }
        if (u.includes("Discovery%20intake")) return Response.json({ values: [intakeHeaders] });
        return Response.json({ values: [] });
      }),
    );

    const drained = await drainDiscoveryStagingQueue(baseConfig, commitEnv, "commit");
    expect(drained.ok).toBe(true);
    expect(drained.blocked).toBeGreaterThanOrEqual(1);
    expect(drained.notes.some((n) => n.startsWith("stage-unavailable:BLOCKED"))).toBe(true);
    expect(stagingPutCalls).toBe(0);
  });
});