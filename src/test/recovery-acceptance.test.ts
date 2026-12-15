import { intakeHeaders } from "@/lib/coordination-contract";
import { describe, expect, it, vi, afterEach } from "vitest";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import { parseDiscoveryIntake } from "@/lib/discovery-intake";
import { reconciliationPreview } from "@/lib/reconciliation-preview";
import { registryHeaders } from "@/lib/registry-integrity";
import { planDigestDelivery, classifyIngestionForDigest, recipientRetryScope } from "@/lib/digest-eligibility";
import { ingest, type AtomicStore, type State } from "@/lib/guarded-ingestion";
import type { Opportunity } from "@/lib/registry-model";

import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";

const origin = TEST_APPLICATION_ORIGIN;
const intakeSecret = "intake-secret-1234567890";
const coordinatorSecret = "coord-secret-123456789012";
const baseEnv: Record<string, string> = hostingTestEnv({
  GOOGLE_ALLOWED_EMAILS: "josh@example.com,darian@example.com",
  RFP_DISCOVERY_INTAKE_SECRET: intakeSecret,
  RFP_COORDINATOR_SECRET: coordinatorSecret,
  RFP_REGISTRY_REFRESH_TOKEN: "refresh-token",
  RFP_WRITER_AUTHORITY_MODE: "memory",
  RFP_WRITER_AUTHORITY_ALLOW_MEMORY: "true",
});

afterEach(() => vi.unstubAllGlobals());

function auth(secret: string) {
  return { authorization: "Bearer " + secret };
}

const insertPayload = {
  schemaVersion: 1 as const,
  discoveryRunId: "RFP-RUN-TEST-01",
  requestId: "req-accept-001",
  submittedAt: "2026-12-12T12:00:00Z",
  kind: "zero_run" as const,
  bundle: { row: ["RFP-RUN-TEST-01", "2026-12-12", "LAB-US-01 v0.2", 0, "Dry run"] },
};

describe("RFP recovery acceptance mapping", () => {
  it("RFP-001 authenticated discovery intake", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: "t" }))
        .mockResolvedValueOnce(Response.json({ values: [intakeHeaders] }))
        .mockResolvedValueOnce(Response.json({ updates: {} })),
    );
    const r = await recoveryGateway(
      new Request(origin + "/api/discovery/intake", {
        method: "POST",
        headers: { ...auth(intakeSecret), origin, "content-type": "application/json" },
        body: JSON.stringify(insertPayload),
      }),
      baseEnv,
    );
    expect(r?.status).toBe(200);
  });

  it("RFP-002 unauthorized intake rejected", async () => {
    const r = await recoveryGateway(
      new Request(origin + "/api/discovery/intake", { method: "POST", headers: { origin, "content-type": "application/json" }, body: "{}" }),
      baseEnv,
    );
    expect(r?.status).toBe(401);
  });

  it("RFP-003 invalid evidence rejected", async () => {
    const r = await recoveryGateway(
      new Request(origin + "/api/discovery/intake", {
        method: "POST",
        headers: { ...auth(intakeSecret), origin, "content-type": "application/json" },
        body: JSON.stringify({ schemaVersion: 9 }),
      }),
      baseEnv,
    );
    expect(r?.status).toBe(400);
  });

  it("RFP-004 duplicate submission handled via idempotent queue key", () => {
    const first = parseDiscoveryIntake(insertPayload);
    const second = parseDiscoveryIntake({ ...insertPayload, submittedAt: "2026-12-12T12:05:00Z" });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.payload.requestId).toBe(second.payload.requestId);
  });

  it("RFP-005 browser-independent ingestion contract", async () => {
    const principal = { subject: "coordinator", scope: ["registry:ingest"] };
    const state: State = {
      snapshot: {
        opportunities: [[...registryHeaders.opportunities]],
        qualification: [[...registryHeaders.qualification]],
        evidence: [[...registryHeaders.evidence]],
        activity: [[...registryHeaders.activity]],
        runs: [[...registryHeaders.runs]],
        sources: [[...registryHeaders.sources]],
      },
      mode: "intelligence",
      owner: "coordinator",
      windowId: "scheduled",
      fence: 1,
      expiresAt: Date.now() + 60_000,
      receipts: new Map(),
    };
    const store: AtomicStore = {
      transaction: async (fn) => {
        const copy = structuredClone(state);
        copy.receipts = new Map(state.receipts);
        const result = fn(copy);
        Object.assign(state, copy);
        return result;
      },
    };
    const out = await ingest(
      store,
      principal,
      {
        requestId: "req-browser-free",
        windowId: "scheduled",
        fence: 1,
        command: { kind: "zero", row: insertPayload.bundle.row },
      },
      () => Date.now(),
    );
    expect(out.status).toBe("COMMITTED");
  });

  it("RFP-006 coordinator blocked without machine registry credentials", async () => {
    const r = await recoveryGateway(new Request(origin + "/api/coordinator/run", { method: "POST", headers: auth(coordinatorSecret) }), {
      ...baseEnv,
      RFP_REGISTRY_REFRESH_TOKEN: "",
    });
    expect((await r?.json())?.blocked).toBe(true);
  });

  it("RFP-010 archived opportunity protection via dry-run planner", () => {
    const snap = {
      opportunities: [[...registryHeaders.opportunities], ["RFP-ARCH", "A", "B", "RFP", "2027-01-01", "", "unknown", "Archived", "", "https://example.com/a", 1]],
      qualification: [[...registryHeaders.qualification], ["RFP-ARCH", "LAB-US-01 v0.2", "UNKNOWN", 10, 100, 10, "RESEARCH", "x"]],
      evidence: [[...registryHeaders.evidence], ["RFP-ARCH", "https://example.com/a", "R", "v"]],
      activity: [[...registryHeaders.activity], ["RFP-ARCH", 1, "New canonical discovery", "R"]],
      runs: [[...registryHeaders.runs], ["R", "2026-12-01", "LAB-US-01 v0.2", 1, ""]],
      sources: [[...registryHeaders.sources]],
    };
    const preview = reconciliationPreview(snap, [
      {
        requestId: "rev-1",
        command: {
          kind: "revision",
          bundle: {
            expected: snap.opportunities[1] as string[],
            opportunity: [...(snap.opportunities[1] as string[]).slice(0, 7), "Closed", ...(snap.opportunities[1] as string[]).slice(8, 10), 2],
            evidence: ["RFP-ARCH", "https://example.com/a2", "R2", "verified"],
            activity: ["RFP-ARCH", 2, "Verified closure", "R2"],
            run: ["R2", "2026-12-12", "LAB-US-01 v0.2", 0, "closure"],
            kind: "closure",
            verifiedByResearch: true,
          },
        },
      },
    ]);
    expect(preview[0]?.status).toBe("BLOCKED");
  });

  it("RFP-021 digest opportunity deduplication", () => {
    const op = (id: string): Opportunity => ({
      id,
      issuer: "I",
      scope: "S",
      type: "RFP",
      deadline: "2027-01-01",
      budget: null,
      basis: "unknown",
      state: "Research",
      notes: "",
      url: "https://example.com/" + id,
      decision: "",
      version: 1,
    });
    const plan = planDigestDelivery({
      now: new Date("2026-12-12T12:00:00Z"),
      opportunities: [op("RFP-A")],
      digestRunId: "DIGEST-1",
      recipients: ["josh@example.com", "darian@example.com"],
      ledger: [
        { digestRunId: "DIGEST-1", opportunityId: "RFP-A", recipientEmail: "josh@example.com", status: "SENT" },
        { digestRunId: "DIGEST-1", opportunityId: "RFP-A", recipientEmail: "darian@example.com", status: "SENT" },
      ],
      ingestionState: "success",
    });
    expect(plan.suppress).toBe(true);
  });

  it("RFP-025 zero-opportunity digest suppression", () => {
    const plan = planDigestDelivery({
      now: new Date("2026-12-12T12:00:00Z"),
      opportunities: [],
      digestRunId: "DIGEST-ZERO",
      recipients: ["josh@example.com"],
      ledger: [],
      ingestionState: classifyIngestionForDigest({
        discoveryCompleted: true,
        ingestionBlocked: false,
        ingestionFailed: false,
        committedMutations: 0,
        eligibleAfterIngestion: 0,
      }),
    });
    expect(plan.suppress).toBe(true);
    const partial = recipientRetryScope("DIGEST-1", "darian@example.com", [
      { digestRunId: "DIGEST-1", opportunityId: "RFP-A", recipientEmail: "darian@example.com", status: "FAILED" },
    ]);
    expect(partial.pending).toEqual(["RFP-A"]);
  });

  it("RFP-026 blocked ingestion digest suppression", () => {
    const plan = planDigestDelivery({
      now: new Date(),
      opportunities: [],
      digestRunId: "DIGEST-2",
      recipients: ["josh@example.com"],
      ledger: [],
      ingestionState: "blocked",
    });
    expect(plan.suppress).toBe(true);
    expect(plan.suppressionReason).toContain("blocked");
  });
});
