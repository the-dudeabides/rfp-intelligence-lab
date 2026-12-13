import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMemoryWriterAuthorityStore,
  createSupabaseWriterAuthorityStore,
  resetWriterAuthorityProductionReadyCache,
  writerAuthorityProductionReady,
} from "@/lib/writer-authority.server";
import { withAuthoritativeCanonicalMutation } from "@/lib/canonical-mutation.server";

const now = 1_700_000_000_000;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("writer authority adapter regressions", () => {
  it("memory adapter retains in-flight state on uncertain outcomes", async () => {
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
    const session = acquired.session;
    await authority.beginCanonicalMutation(session, "req-u", now);
    const end = await authority.endCanonicalMutation(session, "req-u", "uncertain", now);
    expect(end.ok).toBe(true);
    const blocked = await authority.beginCanonicalMutation(session, "req-next", now + 1);
    expect(blocked.ok).toBe(false);
    const acquireBlocked = await authority.tryAcquire({
    owner: "other",
    windowId: "scheduled",
    mode: "intelligence",
    ttlMs: 60_000,
    now: now + 2,
  });
    expect(acquireBlocked.ok).toBe(false);
    const reconciled = await authority.reconcileUncertainMutation(session, "req-u", "aborted_external", now + 3);
    expect(reconciled.ok).toBe(true);
  });

  it("supabase verify calls rfp_verify_writer_session (not unconditional true)", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ valid: false, reason: "stale" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const authority = createSupabaseWriterAuthorityStore({
      mode: "supabase",
      supabaseUrl: "https://example.supabase.co",
      supabaseServiceKey: "service-key",
    });
    const session = {
      owner: "coordinator",
      windowId: "scheduled",
      fence: 3,
      expiresAtMs: now + 60_000,
      mode: "intelligence" as const,
    };
    const valid = await authority.verify(session, now);
    expect(valid).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/rpc/rfp_verify_writer_session"),
      expect.anything(),
    );
  });

  it("production readiness requires successful probe RPC", async () => {
    resetWriterAuthorityProductionReadyCache();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("rfp_writer_authority_probe")) {
          return Response.json({ ok: true, fence: 0 });
        }
        return Response.json({});
      }),
    );
    const ready = await writerAuthorityProductionReady({
      RFP_WRITER_AUTHORITY_MODE: "supabase",
      RFP_SUPABASE_URL: "https://example.supabase.co",
      RFP_SUPABASE_SERVICE_ROLE_KEY: "service-key",
    });
    expect(ready).toBe(true);

    resetWriterAuthorityProductionReadyCache();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ ok: false, reason: "writer_state_row_missing" })),
    );
    const notReady = await writerAuthorityProductionReady({
      RFP_WRITER_AUTHORITY_MODE: "supabase",
      RFP_SUPABASE_URL: "https://example.supabase.co",
      RFP_SUPABASE_SERVICE_ROLE_KEY: "service-key",
    });
    expect(notReady).toBe(false);
  });

  it("RFP-AUTH-01 blocks duplicate in-flight begins without a second Sheets slot", async () => {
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
    const session = acquired.session;
    const first = await authority.beginCanonicalMutation(session, "req-dup", now);
    const second = await authority.beginCanonicalMutation(session, "req-dup", now + 1);
    expect(first).toMatchObject({ ok: true, disposition: "granted" });
    expect(second).toMatchObject({ ok: false, disposition: "in_flight" });
    let writes = 0;
    const inflight = await withAuthoritativeCanonicalMutation(authority, session, "req-dup", () => now + 2, async () => {
      writes++;
      return true;
    });
    expect(inflight.outcome).toBe("in_flight");
    expect(writes).toBe(0);
  });

  it("returns committed_replay without invoking external commit", async () => {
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
    const session = acquired.session;
    await authority.beginCanonicalMutation(session, "req-done", now);
    await authority.endCanonicalMutation(session, "req-done", "committed", now);
    let writes = 0;
    const replay = await withAuthoritativeCanonicalMutation(authority, session, "req-done", () => now + 1, async () => {
      writes++;
      return true;
    });
    expect(replay.outcome).toBe("committed_replay");
    expect(writes).toBe(0);
  });

  it("RFP-AUTH-02 restores manual env after idle paused authority post reconciliation", async () => {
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
    const session = acquired.session;
    await authority.beginCanonicalMutation(session, "req-restore", now);
    await authority.endCanonicalMutation(session, "req-restore", "uncertain", now);
    await authority.reconcileUncertainMutation(session, "req-restore", "aborted_external", now + 1);
    expect(await authority.effectiveAppWriterMode("manual", now + 2)).toBe("manual");
    expect(await authority.effectiveAppWriterMode("paused", now + 3)).toBe("paused");
  });

  it("canonical mutation treats RPC end failure after commit as uncertain", async () => {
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
    const originalEnd = authority.endCanonicalMutation.bind(authority);
    authority.endCanonicalMutation = async (session, requestId, outcome, endNow) => {
      if (outcome === "committed") return { ok: false, reason: "rpc unavailable" };
      return originalEnd(session, requestId, outcome, endNow);
    };
    const result = await withAuthoritativeCanonicalMutation(
      authority,
      acquired.session,
      "req-end-fail",
      () => now,
      async () => true,
    );
    expect(result.outcome).toBe("uncertain");
  });
});