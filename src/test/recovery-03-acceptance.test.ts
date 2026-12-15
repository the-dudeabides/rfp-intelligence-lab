import { describe, expect, it, vi, afterEach } from "vitest";
import { createMemoryWriterAuthorityStore } from "@/lib/writer-authority.server";
import { withAuthoritativeCanonicalMutation } from "@/lib/canonical-mutation.server";
import {
  evaluateDiscoveryRunCompletion,
  type DiscoveryRunManifestRow,
} from "@/lib/discovery-run-completion";
import { buildDigestPlanSheetRow } from "@/lib/digest-plan-sheets.server";
import { registryHeaders } from "@/lib/registry-integrity";
import type { RegistryConfig } from "@/lib/registry-config.server";
import { auxiliaryWorksheetSpecs } from "@/lib/worksheet-init.server";
import { runDigestDeliveryCoordinator } from "@/lib/digest-delivery-coordinator.server";
import { TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";

const now = 1_700_000_000_000;

const manifestComplete = (runId: string, requestIds: string[]): DiscoveryRunManifestRow => ({
  discoveryRunId: runId,
  expectedSubmissionCount: requestIds.length,
  manifestRequestIds: requestIds,
  submissionComplete: true,
  submissionCompletedAt: new Date(now).toISOString(),
  zeroEligibleDeclared: requestIds.length === 1,
  notes: "",
  updatedAt: new Date(now).toISOString(),
});

const baseSnapshot = {
  opportunities: [[...registryHeaders.opportunities]],
  qualification: [[...registryHeaders.qualification]],
  evidence: [[...registryHeaders.evidence]],
  activity: [[...registryHeaders.activity]],
  runs: [[...registryHeaders.runs]],
  sources: [[...registryHeaders.sources]],
};

const config = {
  origin: TEST_APPLICATION_ORIGIN,
  clientId: "test",
  secret: "secret",
  sheet: "fixture",
  redirect: `${TEST_APPLICATION_ORIGIN}/api/auth/google/callback`,
  allowed: ["josh@example.com"],
  digestRecipients: ["josh@example.com"],
  writeEnabled: false,
  writerMode: "manual",
  intakeSecret: "",
  coordinatorSecret: "",
  machineRefreshToken: "refresh",
  digestDeliveryEnabled: false,
  digestFromEmail: "",
  digestTestRecipient: "",
  digestTestSendAuthorized: false,
  digestTestGmailAuthorized: false,
  discoveryStagingSheet: "",
} satisfies RegistryConfig;

afterEach(() => vi.unstubAllGlobals());

describe("RFP-RECOVERY-03 acceptance (local simulated)", () => {
  it("blocks digest when discovery submission completion marker missing", () => {
    const row = buildDigestPlanSheetRow({
      discoveryRunId: "RFP-RUN-1",
      digestRunId: "RFP-RUN-1",
      intakeRows: [],
      snapshot: baseSnapshot,
      config,
      ledger: [],
      now: new Date(now),
      manifest: {
        ...manifestComplete("RFP-RUN-1", ["a"]),
        submissionComplete: false,
      },
    });
    expect(row.suppressDelivery).toBe(true);
  });

  it("detects missing manifest submissions vs intake", () => {
    const evalState = evaluateDiscoveryRunCompletion(manifestComplete("RFP-RUN-1", ["a", "b"]), [
      { discoveryRunId: "RFP-RUN-1", requestId: "a", status: "COMMITTED", outcome: "COMMITTED" },
    ], "RFP-RUN-1");
    expect(evalState.missingRequestIds).toEqual(["b"]);
    expect(evalState.readyForDigestEligibility).toBe(false);
  });

  it("detects late submissions after completion marker", () => {
    const evalState = evaluateDiscoveryRunCompletion(manifestComplete("RFP-RUN-1", ["a"]), [
      { discoveryRunId: "RFP-RUN-1", requestId: "a", status: "COMMITTED", outcome: "COMMITTED" },
      { discoveryRunId: "RFP-RUN-1", requestId: "late", status: "PENDING", outcome: "" },
    ], "RFP-RUN-1");
    expect(evalState.lateSubmissionsDetected).toBe(true);
    expect(evalState.readyForDigestEligibility).toBe(false);
  });

  it("distinguishes zero-eligible complete run from partial discovery", () => {
    const zeroManifest = manifestComplete("RFP-RUN-Z", ["zero"]);
    const zero = evaluateDiscoveryRunCompletion(zeroManifest, [
      { discoveryRunId: "RFP-RUN-Z", requestId: "zero", status: "COMMITTED", outcome: "COMMITTED" },
    ], "RFP-RUN-Z");
    expect(zero.readyForDigestEligibility).toBe(true);
    expect(zero.ingestionProcessingComplete).toBe(true);

    const partial = evaluateDiscoveryRunCompletion(null, [], "RFP-RUN-P");
    expect(partial.readyForDigestEligibility).toBe(false);
    expect(partial.suppressionReason).toMatch(/manifest missing/i);
  });

  it("adversarial interleaving: second canonical mutation blocked while first in flight", async () => {
    const authority = createMemoryWriterAuthorityStore();
    const acquire = await authority.tryAcquire({
      owner: "coordinator",
      windowId: "scheduled",
      mode: "intelligence",
      ttlMs: 60_000,
      now,
    });
    expect(acquire.ok).toBe(true);
    if (!acquire.ok) return;
    const session = acquire.session;
    const gate1 = await authority.beginCanonicalMutation(session, "req-a", now);
    expect(gate1.ok).toBe(true);
    const gate2 = await authority.beginCanonicalMutation(session, "req-b", now);
    expect(gate2.ok).toBe(false);
    await authority.endCanonicalMutation(session, "req-a", "committed", now);
    const gate3 = await authority.beginCanonicalMutation(session, "req-b", now + 1);
    expect(gate3.ok).toBe(true);
  });

  it("stale ownership cannot commit canonical mutation after fence loss", async () => {
    const authority = createMemoryWriterAuthorityStore();
    const first = await authority.tryAcquire({
      owner: "coordinator",
      windowId: "scheduled",
      mode: "intelligence",
      ttlMs: 60_000,
      now,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await authority.release(first.session, now + 1);
    const second = await authority.tryAcquire({
      owner: "coordinator",
      windowId: "scheduled",
      mode: "intelligence",
      ttlMs: 60_000,
      now: now + 2,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    let commits = 0;
    const stale = await withAuthoritativeCanonicalMutation(authority, first.session, "stale-req", () => now + 3, async () => {
      commits++;
      return true;
    });
    expect(stale.outcome).toBe("blocked");
    expect(commits).toBe(0);
  });

  it("disabled digest delivery performs no ledger writes", async () => {
    const manifestRow = [
      "RFP-RUN-D",
      1,
      JSON.stringify(["req-1"]),
      "TRUE",
      new Date(now).toISOString(),
      "TRUE",
      "",
      new Date(now).toISOString(),
    ];
    const planRow = [
      "RFP-RUN-D",
      "RFP-RUN-D",
      "TRUE",
      "zero_eligible",
      "FALSE",
      "",
      "",
      JSON.stringify([{ email: "josh@example.com", sentOpportunityIds: [], retryOpportunityIds: [] }]),
      new Date(now).toISOString(),
    ];
    const intakeRow = [
      "RFP-RUN-D:req-1",
      "RFP-RUN-D",
      "req-1",
      new Date(now).toISOString(),
      "zero_run",
      "{}",
      "COMMITTED",
      "COMMITTED",
      "coordinator",
      new Date(now).toISOString(),
      "",
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "tok" });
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
        if (u.includes("Discovery%20run%20manifest")) {
          return Response.json({
            values: [
              ["Discovery run ID", "Expected submission count", "Manifest request IDs JSON", "Submission complete", "Submission completed at", "Zero eligible declared", "Notes", "Updated at"],
              manifestRow,
            ],
          });
        }
        if (u.includes("Digest%20delivery%20plan")) {
          return Response.json({
            values: [
              ["Discovery run ID", "Digest run ID", "Intake complete", "Ingestion state", "Suppress delivery", "Suppression reason", "Eligible opportunity IDs", "Recipient delivery JSON", "Updated at"],
              planRow,
            ],
          });
        }
        if (u.includes("Discovery%20intake")) {
          return Response.json({
            values: [
              ["Intake ID", "Discovery run ID", "Request ID", "Submitted at", "Kind", "Payload JSON", "Status", "Outcome", "Principal", "Processed at", "Rejection reason"],
              intakeRow,
            ],
          });
        }
        if (u.includes("Digest%20ledger") && u.includes(":append")) throw new Error("ledger append must not run when delivery disabled");
        if (u.includes("Digest%20ledger")) return Response.json({ values: [["Digest run ID", "Canonical opportunity ID", "Recipient email", "Delivery status", "Sent at", "Attempt ID"]] });
        return Response.json({ values: [] });
      }),
    );
    const outcome = await runDigestDeliveryCoordinator(config, () => now);
    expect(outcome.blocked).toBe(true);
    expect(outcome.transport).toBe("disabled");
    expect(outcome.sent).toBe(0);
  });

  it("worksheet init contract exposes seven auxiliary specs", () => {
    expect(auxiliaryWorksheetSpecs.length).toBe(7);
    expect(auxiliaryWorksheetSpecs.map((s) => s.title)).toContain("Discovery run manifest");
  });
});