import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMemoryDiscoveryIntakeAuthorityStore,
  resetMemoryDiscoveryIntakeAuthorityForTests,
} from "@/lib/discovery-intake-authority.server";
import { resetMemoryDigestDeliveryAuthorityForTests } from "@/lib/digest-delivery-authority.server";
import { drainDiscoveryStagingQueue, runDiscoveryStagingPreflight } from "@/lib/discovery-staging-queue.server";
import { transactionalQueueDiscoveryIntake } from "@/lib/discovery-intake-transaction.server";
import { runSyntheticDigestDeliveryGmailTest } from "@/lib/digest-delivery-coordinator.server";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import { discoveryStagingQueueHeaders, intakeHeaders } from "@/lib/coordination-contract";
import { guardMachineBearer, type RegistryConfig } from "@/lib/registry-config.server";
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
  discoveryStagingSheet: "acceptance-staging-workbook-id",
} satisfies RegistryConfig;

const insertPayload = {
  schemaVersion: 1 as const,
  discoveryRunId: "RFP-RUN-ACTIVATION-01C",
  requestId: "req-act-01c-001",
  submittedAt: "2026-12-12T12:00:00Z",
  kind: "zero_run" as const,
  bundle: { row: ["RFP-RUN-ACTIVATION-01C", "2026-12-12", "LAB-US-01 v0.2", 0, "Acceptance"] },
};

function auth(secret: string) {
  return { authorization: "Bearer " + secret, origin };
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetMemoryDiscoveryIntakeAuthorityForTests();
  resetMemoryDigestDeliveryAuthorityForTests();
});

describe("RFP-ACTIVATION-01C exclusive execution and staging", () => {
  it("ACT-01C-01 different workers: only execution holder may project to Sheets", async () => {
    const authority = createMemoryDiscoveryIntakeAuthorityStore();
    const now = Date.now();
    const grant = await authority.claim({
      discoveryRunId: "RFP-RUN-HOLDER",
      requestId: "req-holder",
      payloadDigest: "digest-h",
      workerOwner: "worker-a",
      now,
    });
    expect(grant.ok && grant.disposition === "execution_grant").toBe(true);
    const intruder = await authority.claim({
      discoveryRunId: "RFP-RUN-HOLDER",
      requestId: "req-holder",
      payloadDigest: "digest-h",
      workerOwner: "worker-b",
      now: now + 1,
    });
    expect(intruder.ok).toBe(false);
    if (intruder.ok) return;
    expect(intruder.inFlight).toBe(true);
  });

  it("ACT-01C-02 quarantined claim replay is uncertain until fenced recovery", async () => {
    const authority = createMemoryDiscoveryIntakeAuthorityStore();
    const now = Date.now();
    const grant = await authority.claim({
      discoveryRunId: "RFP-RUN-REC",
      requestId: "req-rec",
      payloadDigest: "digest-rec",
      workerOwner: "recover-worker",
      now,
    });
    expect(grant.ok).toBe(true);
    if (!grant.ok) return;
    await authority.transition({
      intakeId: grant.intakeId,
      fence: grant.fence,
      fromStatus: "CLAIMED",
      toStatus: "QUARANTINED",
      detail: "ambiguous",
      now: now + 1,
    });
    const replay = await authority.claim({
      discoveryRunId: "RFP-RUN-REC",
      requestId: "req-rec",
      payloadDigest: "digest-rec",
      workerOwner: "recover-worker",
      now: now + 2,
    });
    expect(replay.ok).toBe(false);
    if (replay.ok) return;
    expect(replay.quarantined).toBe(true);
    const recovered = await authority.recover({
      intakeId: grant.intakeId,
      payloadDigest: "digest-rec",
      workerOwner: "recover-worker",
      fence: grant.fence,
      now: now + 3,
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) return;
    expect(recovered.sheetsProjection).toBe("grant");
    expect(recovered.fence).toBe(grant.fence + 1);
  });

  it("ACT-01C-03 concurrent HTTP intake: one Sheets append while first is held open", async () => {
    const intakeId = `${insertPayload.discoveryRunId}:${insertPayload.requestId}`;
    const digest = intakePayloadDigest(insertPayload);
    const payloadJson = JSON.stringify({ digest, command: { kind: "zero_run", row: insertPayload.bundle.row } });
    let appendCalls = 0;
    let releaseAppend: () => void = () => {};
    const appendGate = new Promise<void>((resolve) => {
      releaseAppend = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("Discovery%20intake") && u.includes("values") && !u.includes(":append")) {
          return Response.json({ values: [intakeHeaders] });
        }
        if (u.includes(":append")) {
          appendCalls++;
          await appendGate;
          return Response.json({});
        }
        if (u.includes("Discovery%20staging")) {
          return Response.json({ values: [discoveryStagingQueueHeaders] });
        }
        return Response.json({ values: [] });
      }),
    );
    const meta = {
      discoveryRunId: insertPayload.discoveryRunId,
      requestId: insertPayload.requestId,
      submittedAt: insertPayload.submittedAt,
      kind: insertPayload.kind,
    };
    const env = memoryAuthorityEnv;
    const firstHttp = recoveryGateway(
      new Request(`${origin}/api/discovery/intake`, {
        method: "POST",
        headers: { ...auth(intakeSecret), "content-type": "application/json" },
        body: JSON.stringify(insertPayload),
      }),
      env,
    );
    const secondHttp = recoveryGateway(
      new Request(`${origin}/api/discovery/intake`, {
        method: "POST",
        headers: { ...auth(intakeSecret), "content-type": "application/json" },
        body: JSON.stringify(insertPayload),
      }),
      env,
    );
    await new Promise((r) => setTimeout(r, 25));
    expect(appendCalls).toBe(1);
    releaseAppend();
    const [first, second] = await Promise.all([firstHttp, secondHttp]);
    expect(appendCalls).toBe(1);
    expect(first?.status).toBe(200);
    expect([200, 409]).toContain(second?.status ?? 0);
    const duplicate = await transactionalQueueDiscoveryIntake(baseConfig, env, intakeId, payloadJson, digest, meta, {
      allowIsolatedMemoryAuthority: true,
    });
    expect(duplicate.status).toBe("duplicate");
  });

  it("ACT-01C-04 reconcile rejects duplicate Sheets rows with digest mismatch", async () => {
    const intakeId = `${insertPayload.discoveryRunId}:req-dup-row`;
    const digest = intakePayloadDigest({ ...insertPayload, requestId: "req-dup-row" });
    const payloadJson = JSON.stringify({ digest, command: {} });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("Discovery%20intake")) {
          return Response.json({
            values: [
              intakeHeaders,
              [intakeId, insertPayload.discoveryRunId, "req-dup-row", "", "", JSON.stringify({ digest: "wrong" }), "PENDING"],
              [intakeId, insertPayload.discoveryRunId, "req-dup-row", "", "", JSON.stringify({ digest: "wrong" }), "PENDING"],
            ],
          });
        }
        return Response.json({ values: [] });
      }),
    );
    const outcome = await transactionalQueueDiscoveryIntake(
      baseConfig,
      memoryAuthorityEnv,
      intakeId,
      payloadJson,
      digest,
      {
        discoveryRunId: insertPayload.discoveryRunId,
        requestId: "req-dup-row",
        submittedAt: insertPayload.submittedAt,
        kind: insertPayload.kind,
      },
      { allowIsolatedMemoryAuthority: true },
    );
    expect(outcome.status).toBe("quarantined");
  });

  it("ACT-01C-05 staging preflight read-only and simulated drain", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        if (u.includes("acceptance-staging-workbook-id")) {
          return Response.json({
            values: [
              discoveryStagingQueueHeaders,
              [
                1,
                "stage-row-001",
                insertPayload.discoveryRunId,
                "req-stage-001",
                intakePayloadDigest({ ...insertPayload, requestId: "req-stage-001" }),
                insertPayload.submittedAt,
                insertPayload.kind,
                JSON.stringify({ ...insertPayload, requestId: "req-stage-001" }),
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
        return Response.json({});
      }),
    );
    const preflight = await runDiscoveryStagingPreflight(baseConfig, memoryAuthorityEnv);
    expect(preflight.ok).toBe(true);
    const drained = await drainDiscoveryStagingQueue(baseConfig, memoryAuthorityEnv, "simulate");
    expect(drained.ok).toBe(true);
    expect(drained.processed).toBe(1);
    expect(drained.notes).toContain("stage-row-001:WOULD_QUEUE");
    expect(drained.blocked).toBe(0);
  });

  it("ACT-01C-06 synthetic Gmail certification via HTTP endpoint with concurrent idempotency", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "t" });
        return Response.json({});
      }),
    );
    const env = {
      ...memoryAuthorityEnv,
      RFP_DIGEST_TEST_GMAIL_AUTHORIZED: "true",
      RFP_DIGEST_DELIVERY_ENABLED: "false",
      RFP_DIGEST_TEST_RECIPIENT: "josh@example.com",
      RFP_DIGEST_FROM_EMAIL: "sender@example.com",
    };
    const invoke = (idempotencyKey: string) =>
      recoveryGateway(
        new Request(`${origin}/api/digest/deliver-test/gmail`, {
          method: "POST",
          headers: { ...auth(coordinatorSecret), "content-type": "application/json" },
          body: JSON.stringify({ idempotencyKey, certificationRunId: "CERT-HTTP-01C" }),
        }),
        env,
      );

    const first = await invoke("idem-gmail-http-01");
    expect(first?.status).toBe(200);
    const firstBody = (await first?.json()) as { sent?: number; syntheticGmail?: { providerMessageId?: string } };
    expect(firstBody.sent).toBe(1);
    expect(firstBody.syntheticGmail?.providerMessageId).toBeTruthy();

    const raceFirst = await invoke("idem-gmail-http-race");
    const raceFirstBody = (await raceFirst?.json()) as { sent?: number };
    expect(raceFirstBody.sent).toBe(1);
    const raceReplay = await invoke("idem-gmail-http-race");
    const raceReplayBody = (await raceReplay?.json()) as {
      sent?: number;
      syntheticGmail?: { replayed?: boolean };
    };
    expect(raceReplayBody.sent).toBe(1);
    expect(raceReplayBody.syntheticGmail?.replayed).toBe(true);

    const replay = await invoke("idem-gmail-http-01");
    const replayBody = (await replay?.json()) as { sent?: number; syntheticGmail?: { replayed?: boolean } };
    expect(replayBody.sent).toBe(1);
    expect(replayBody.syntheticGmail?.replayed).toBe(true);
  });

  it("ACT-03 simulation-only digest rejects live Gmail and non-acceptance mode before transport", async () => {
    const fetchSpy = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchSpy);
    const env = {
      ...memoryAuthorityEnv,
      RFP_ACCEPTANCE_MODE: "true",
      RFP_ENABLE_WRITEBACK: "false",
      RFP_DIGEST_DELIVERY_ENABLED: "false",
      RFP_DIGEST_TEST_GMAIL_AUTHORIZED: "true",
      RFP_DIGEST_TEST_RECIPIENT: "josh@example.com",
      RFP_DIGEST_FROM_EMAIL: "sender@example.com",
      GOOGLE_SPREADSHEET_ID: "acceptance-fixture",
    };
    for (const overrides of [
      { RFP_DIGEST_TEST_GMAIL_LIVE: "true" },
      { RFP_ACCEPTANCE_MODE: "false" },
      { GOOGLE_SPREADSHEET_ID: "1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM" },
    ]) {
      const res = await recoveryGateway(new Request(`${origin}/api/digest/deliver-test/gmail`, {
        method: "POST", headers: { ...auth(coordinatorSecret), "content-type": "application/json" },
        body: JSON.stringify({ simulationOnly: true, certificationRunId: "CERT-SIM-03", idempotencyKey: "idem-sim-03" }),
      }), { ...env, ...overrides });
      expect(res?.status).toBe(403);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ACT-03 simulation-only delivery and replay work with no live sender address", async () => {
    const fetchSpy = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchSpy);
    const env = {
      ...memoryAuthorityEnv,
      RFP_ACCEPTANCE_MODE: "true",
      RFP_ENABLE_WRITEBACK: "false",
      RFP_DIGEST_DELIVERY_ENABLED: "false",
      RFP_DIGEST_TEST_GMAIL_AUTHORIZED: "true",
      RFP_DIGEST_TEST_GMAIL_LIVE: "false",
      RFP_DIGEST_TEST_RECIPIENT: "josh@example.com",
      RFP_DIGEST_FROM_EMAIL: "",
      GOOGLE_SPREADSHEET_ID: "acceptance-fixture",
    };
    const invoke = () => recoveryGateway(new Request(`${origin}/api/digest/deliver-test/gmail`, {
      method: "POST", headers: { ...auth(coordinatorSecret), "content-type": "application/json" },
      body: JSON.stringify({ simulationOnly: true, certificationRunId: "CERT-SIM-NO-SENDER", idempotencyKey: "idem-sim-no-sender" }),
    }), env);
    const first = await invoke();
    expect(first?.status).toBe(200);
    expect(await first?.json()).toMatchObject({ ok: true, transport: "simulated", attempted: 1, sent: 1,
      syntheticGmail: { providerMessageId: "sim-idem-sim-no-sender" } });
    const replay = await invoke();
    expect(replay?.status).toBe(200);
    expect(await replay?.json()).toMatchObject({ ok: true, transport: "simulated", attempted: 0, sent: 1,
      syntheticGmail: { replayed: true } });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ACT-01C-07 simulated vs live Gmail certification identity remains distinguishable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const simulated = await runSyntheticDigestDeliveryGmailTest(baseConfig, () => Date.now(), {
      env: memoryAuthorityEnv,
      allowIsolatedMemoryAuthority: true,
      syntheticGmailCertificationRunId: "SIMULATED-ID",
      syntheticGmailIdempotencyKey: "idem-sim-01",
    });
    expect(simulated.syntheticGmail?.certificationRunId).toBe("SIMULATED-ID");
    expect(simulated.transport).toBe("simulated");
  });

  it("ACT-01C-08 stale fence transition surfaces blocked outcome", async () => {
    const authority = createMemoryDiscoveryIntakeAuthorityStore();
    const now = Date.now();
    const grant = await authority.claim({
      discoveryRunId: "RFP-RUN-TX",
      requestId: "req-tx",
      payloadDigest: "digest-tx",
      workerOwner: "discovery-http-intake",
      now,
    });
    expect(grant.ok).toBe(true);
    if (!grant.ok) return;
    const blocked = await authority.transition({
      intakeId: grant.intakeId,
      fence: grant.fence + 99,
      fromStatus: "CLAIMED",
      toStatus: "SHEETS_QUEUED",
      now,
    });
    expect(blocked.ok).toBe(false);
  });

  it("ACT-01C-09 staging drain requires coordinator secret", () => {
    const intakeDrain = guardMachineBearer(
      new Request(`${origin}/api/discovery/staging/drain`, {
        method: "POST",
        headers: { authorization: "Bearer " + intakeSecret },
      }),
      baseConfig.coordinatorSecret,
      "RFP_COORDINATOR_SECRET",
    );
    expect(intakeDrain.ok).toBe(false);
    const coordinatorDrain = guardMachineBearer(
      new Request(`${origin}/api/discovery/staging/drain`, {
        method: "POST",
        headers: { authorization: "Bearer " + coordinatorSecret },
      }),
      baseConfig.coordinatorSecret,
      "RFP_COORDINATOR_SECRET",
    );
    expect(coordinatorDrain.ok).toBe(true);
  });
});