import { describe, expect, it } from "vitest";
import { ingest, type AtomicStore, type Request, type State } from "@/lib/guarded-ingestion";
import { registryHeaders } from "@/lib/registry-integrity";
import { effectiveWriterMode } from "@/lib/sheets-registry.server";
import {
  leaseHeldByOther,
  leaseIsHeld,
  proposeLeaseAcquisition,
  verifyLeaseOwnership,
  releasedLease,
} from "@/lib/writer-lease.server";
import { intakeBatchComplete, buildDigestPlanSheetRow } from "@/lib/digest-plan-sheets.server";
import { createMemoryWriterAuthorityStore } from "@/lib/writer-authority.server";
import { withAuthoritativeCanonicalMutation } from "@/lib/canonical-mutation.server";
import type { RegistryConfig } from "@/lib/registry-config.server";

const now = 1_700_000_000_000;

describe("INT-03 concurrency acceptance (simulated)", () => {
  it("RFP-006 simultaneous coordinator lease attempts: second writer blocked while lease held", () => {
    const held = {
      mode: "intelligence",
      owner: "coordinator",
      windowId: "scheduled",
      fence: 4,
      expiresAtMs: now + 60_000,
      updatedAt: new Date(now).toISOString(),
      notes: "active",
    };
    const attemptB = proposeLeaseAcquisition(
      held,
      { mode: "intelligence", owner: "coordinator-duplicate", windowId: "scheduled", notes: "race" },
      now,
    );
    expect(attemptB).toBeNull();
    expect(leaseHeldByOther(held, "coordinator-duplicate", now)).toBe(true);
  });

  it("RFP-006 coordinator lease expiration allows re-acquisition with incremented fence", () => {
    const expired = {
      mode: "intelligence",
      owner: "coordinator",
      windowId: "scheduled",
      fence: 2,
      expiresAtMs: now - 1,
      updatedAt: new Date(now).toISOString(),
      notes: "stale",
    };
    expect(leaseIsHeld(expired, now)).toBe(false);
    const next = proposeLeaseAcquisition(
      expired,
      { mode: "intelligence", owner: "coordinator", windowId: "scheduled", notes: "renew" },
      now + 1,
    );
    expect(next?.fence).toBe(3);
  });

  it("RFP-006 application decision collision: active intelligence lease overrides manual env mode", () => {
    const lease = {
      mode: "intelligence",
      owner: "coordinator",
      windowId: "scheduled",
      fence: 5,
      expiresAtMs: now + 120_000,
      updatedAt: new Date(now).toISOString(),
      notes: "",
    };
    expect(effectiveWriterMode("manual", lease, now)).toBe("intelligence");
  });

  it("RFP-006 fencing token enforcement blocks stale coordinator commit", async () => {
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
      fence: 9,
      expiresAt: now + 60_000,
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
    const principal = { subject: "coordinator", scope: ["registry:ingest"] };
    const request: Request = {
      requestId: "req-fence-stale",
      windowId: "scheduled",
      fence: 8,
      command: { kind: "zero", row: ["RFP-RUN", "2026-12-12", "LAB-US-01 v0.2", 0, "x"] },
    };
    expect((await ingest(store, principal, request, () => now)).status).toBe("BLOCKED");
    expect(state.receipts.size).toBe(0);
  });

  it("RFP-006 duplicate request handling across concurrent ingestion contexts", async () => {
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
      expiresAt: now + 60_000,
      receipts: new Map(),
    };
    let tail: Promise<unknown> = Promise.resolve();
    const store: AtomicStore = {
      transaction: async (fn) => {
        const task = tail.then(() => {
          const copy = structuredClone(state);
          copy.receipts = new Map(state.receipts);
          const result = fn(copy);
          Object.assign(state, copy);
          return result;
        });
        tail = task.catch(() => {});
        return task;
      },
    };
    const principal = { subject: "coordinator", scope: ["registry:ingest"] };
    const request: Request = {
      requestId: "req-dup-concurrent",
      windowId: "scheduled",
      fence: 1,
      command: { kind: "zero", row: ["RFP-RUN-DUP", "2026-12-12", "LAB-US-01 v0.2", 0, "dup"] },
    };
    const results = await Promise.all([
      ingest(store, principal, request, () => now),
      ingest(store, principal, request, () => now),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["COMMITTED", "NOOP"]);
  });

  it("RFP-006 lease ownership verification rejects stale writer after release", () => {
    const active = {
      mode: "intelligence",
      owner: "coordinator",
      windowId: "scheduled",
      fence: 3,
      expiresAtMs: now + 30_000,
      updatedAt: new Date(now).toISOString(),
      notes: "",
    };
    const afterRelease = releasedLease(active.fence, now + 5_000);
    expect(verifyLeaseOwnership(afterRelease, active, now + 5_000)).toBe(false);
  });

  it("INT-03 adversarial interleaving between authority verify and external Sheets write", async () => {
    const authority = createMemoryWriterAuthorityStore();
    const acquired = await authority.tryAcquire({
      owner: "coordinator",
      windowId: "scheduled",
      mode: "intelligence",
      ttlMs: 60_000,
      now,
    });
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    let externalWrite = false;
    const result = await withAuthoritativeCanonicalMutation(authority, acquired.session, "req-interleave", () => now, async () => {
      externalWrite = true;
      return externalWrite;
    });
    expect(result.outcome).toBe("committed");
    const stale = await withAuthoritativeCanonicalMutation(authority, acquired.session, "req-interleave-2", () => now, async () => {
      throw new Error("external sheets failure");
    });
    expect(stale.outcome).toBe("uncertain");
  });

  it("INT-02 digest blocked until discovery manifest + intake terminal states committed", () => {
    const config = {
      writerMode: "manual",
      allowed: ["josh@example.com"],
    } as RegistryConfig;
    const manifest = {
      discoveryRunId: "RFP-RUN-1",
      expectedSubmissionCount: 1,
      manifestRequestIds: ["a"],
      submissionComplete: true,
      submissionCompletedAt: new Date(now).toISOString(),
      zeroEligibleDeclared: false,
      notes: "",
      updatedAt: new Date(now).toISOString(),
    };
    const snapshot = {
      opportunities: [[...registryHeaders.opportunities]],
      qualification: [[...registryHeaders.qualification]],
      evidence: [[...registryHeaders.evidence]],
      activity: [[...registryHeaders.activity]],
      runs: [[...registryHeaders.runs]],
      sources: [[...registryHeaders.sources]],
    };
    const pending = buildDigestPlanSheetRow({
      discoveryRunId: "RFP-RUN-1",
      digestRunId: "RFP-RUN-1",
      intakeRows: [{ discoveryRunId: "RFP-RUN-1", requestId: "a", status: "PENDING", outcome: "" }],
      snapshot,
      config,
      ledger: [],
      now: new Date(now),
      manifest,
    });
    expect(pending.suppressDelivery).toBe(true);
    expect(intakeBatchComplete([{ discoveryRunId: "RFP-RUN-1", requestId: "a", status: "PENDING", outcome: "" }], "RFP-RUN-1")).toBe(
      false,
    );
    const done = buildDigestPlanSheetRow({
      discoveryRunId: "RFP-RUN-1",
      digestRunId: "RFP-RUN-1",
      intakeRows: [{ discoveryRunId: "RFP-RUN-1", requestId: "a", status: "COMMITTED", outcome: "COMMITTED" }],
      snapshot,
      config,
      ledger: [],
      now: new Date(now),
      manifest,
    });
    expect(done.intakeComplete).toBe(true);
  });
});