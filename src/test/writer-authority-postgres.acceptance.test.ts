import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import {
  applyWriterAuthorityMigrations,
  resetWriterAuthorityState,
  rpcJson,
  serverNowMs,
  writerAuthorityDatabaseUrl,
} from "./writer-authority-postgres.harness";

const dbUrl = writerAuthorityDatabaseUrl();
const describeHosted = dbUrl ? describe : describe.skip;

describeHosted("RFP-RECOVERY-05 writer authority (Postgres transactional)", () => {
  const pool = new pg.Pool(dbUrl ? { connectionString: dbUrl, max: 4 } : undefined);

  beforeAll(async () => {
    const client = await pool.connect();
    try {
      await applyWriterAuthorityMigrations(client);
    } finally {
      client.release();
    }
  });

  beforeEach(async () => {
    const client = await pool.connect();
    try {
      await resetWriterAuthorityState(client);
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("concurrent acquisition: exactly one active mutation owner", async () => {
    const now = serverNowMs();
    const ttl = 60_000;
    const [a, b] = await Promise.all([
      pool.connect(),
      pool.connect(),
    ]);
    try {
      const [left, right] = await Promise.all([
        rpcJson<{ acquired?: boolean; fence?: number }>(a, "rfp_acquire_writer_session", [
          "coordinator-a",
          "win-a",
          "intelligence",
          ttl,
          now,
        ]),
        rpcJson<{ acquired?: boolean; fence?: number }>(b, "rfp_acquire_writer_session", [
          "coordinator-b",
          "win-b",
          "intelligence",
          ttl,
          now,
        ]),
      ]);
      const winners = [left, right].filter((r) => r.acquired);
      expect(winners).toHaveLength(1);
    } finally {
      a.release();
      b.release();
    }
  });

  it("rejects stale fence at mutation begin", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now,
      ]);
      expect(acquired.acquired).toBe(true);
      const fence = Number(acquired.fence);
      const stale = await rpcJson<{ allowed?: boolean; reason?: string }>(client, "rfp_begin_canonical_mutation", [
        "coordinator",
        "scheduled",
        fence - 1,
        "req-stale",
        now + 1,
      ]);
      expect(stale.allowed).not.toBe(true);
    } finally {
      client.release();
    }
  });

  it("rejects expired session at verify and release", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        1000,
        now,
      ]);
      expect(acquired.acquired).toBe(true);
      await client.query(`update rfp_authority.writer_state set expires_at_ms = $1 where id = 1`, [now - 1000]);
      const expiredNow = now + 1;
      const verify = await rpcJson<{ valid?: boolean }>(client, "rfp_verify_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        acquired.fence,
        expiredNow,
      ]);
      expect(verify.valid).not.toBe(true);
      const release = await rpcJson<{ released?: boolean }>(client, "rfp_release_writer_session", [
        "coordinator",
        acquired.fence,
        expiredNow,
      ]);
      expect(release.released).not.toBe(true);
    } finally {
      client.release();
    }
  });

  it("protects in-flight mutation and quarantines uncertain outcomes", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now,
      ]);
      const fence = Number(acquired.fence);
      const beginA = await rpcJson<{ allowed?: boolean }>(client, "rfp_begin_canonical_mutation", [
        "coordinator",
        "scheduled",
        fence,
        "req-a",
        now + 1,
      ]);
      expect(beginA.allowed).toBe(true);
      const beginB = await rpcJson<{ allowed?: boolean; reason?: string }>(client, "rfp_begin_canonical_mutation", [
        "coordinator",
        "scheduled",
        fence,
        "req-b",
        now + 2,
      ]);
      expect(beginB.allowed).not.toBe(true);
      await rpcJson(client, "rfp_end_canonical_mutation", ["coordinator", fence, "req-a", "uncertain", now + 3]);
      const blockedAcquire = await rpcJson<{ acquired?: boolean; reason?: string }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now + 4,
      ]);
      expect(blockedAcquire.acquired).not.toBe(true);
      expect(String(blockedAcquire.reason)).toMatch(/reconcile/i);
      const reconciled = await rpcJson<{ ok?: boolean }>(client, "rfp_reconcile_uncertain_mutation", [
        "coordinator",
        fence,
        "req-a",
        "aborted_external",
        now + 5,
      ]);
      expect(reconciled.ok).toBe(true);
    } finally {
      client.release();
    }
  });

  it("RFP-AUTH-01 rejects duplicate in-flight begin with identical request ID", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now,
      ]);
      const fence = Number(acquired.fence);
      const req = "req-inflight-dup";
      const first = await rpcJson<{ allowed?: boolean; disposition?: string }>(client, "rfp_begin_canonical_mutation", [
        "coordinator",
        "scheduled",
        fence,
        req,
        now + 1,
      ]);
      const second = await rpcJson<{ allowed?: boolean; disposition?: string; reason?: string }>(
        client,
        "rfp_begin_canonical_mutation",
        ["coordinator", "scheduled", fence, req, now + 2],
      );
      expect(first.allowed).toBe(true);
      expect(first.disposition).toBe("granted");
      expect(second.allowed).not.toBe(true);
      expect(second.disposition).toBe("in_flight");
      const { rows } = await client.query(
        `select count(*)::int as n from rfp_authority.mutation_audit where request_id = $1 and outcome = 'mutation_begin'`,
        [req],
      );
      expect(rows[0]?.n).toBe(1);
    } finally {
      client.release();
    }
  });

  it("returns committed_replay for finished committed request IDs", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now,
      ]);
      const fence = Number(acquired.fence);
      const req = "req-committed-replay";
      await rpcJson(client, "rfp_begin_canonical_mutation", ["coordinator", "scheduled", fence, req, now + 1]);
      await rpcJson(client, "rfp_end_canonical_mutation", ["coordinator", fence, req, "committed", now + 2]);
      const replay = await rpcJson<{ allowed?: boolean; disposition?: string }>(client, "rfp_begin_canonical_mutation", [
        "coordinator",
        "scheduled",
        fence,
        req,
        now + 3,
      ]);
      expect(replay.allowed).not.toBe(true);
      expect(replay.disposition).toBe("committed_replay");
    } finally {
      client.release();
    }
  });

  it("RFP-AUTH-02 restores manual app mode after idle pause post reconciliation", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now,
      ]);
      const fence = Number(acquired.fence);
      await rpcJson(client, "rfp_begin_canonical_mutation", ["coordinator", "scheduled", fence, "req-manual-restore", now + 1]);
      await rpcJson(client, "rfp_end_canonical_mutation", ["coordinator", fence, "req-manual-restore", "uncertain", now + 2]);
      await rpcJson(client, "rfp_reconcile_uncertain_mutation", [
        "coordinator",
        fence,
        "req-manual-restore",
        "aborted_external",
        now + 3,
      ]);
      const manual = await rpcJson<{ mode?: string }>(client, "rfp_effective_app_writer_mode", ["manual", now + 4]);
      expect(manual.mode).toBe("manual");
      const admin = await rpcJson<{ ok?: boolean }>(client, "rfp_set_administrative_pause", [true, now + 5]);
      expect(admin.ok).toBe(true);
      const paused = await rpcJson<{ mode?: string }>(client, "rfp_effective_app_writer_mode", ["manual", now + 6]);
      expect(paused.mode).toBe("paused");
    } finally {
      client.release();
    }
  });

  it("releases lease and allows manual reacquisition", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const intel = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now,
      ]);
      const fence = Number(intel.fence);
      const released = await rpcJson<{ released?: boolean }>(client, "rfp_release_writer_session", [
        "coordinator",
        fence,
        now + 1,
      ]);
      expect(released.released).toBe(true);
      const manual = await rpcJson<{ acquired?: boolean }>(client, "rfp_acquire_writer_session", [
        "human",
        "manual-window",
        "manual",
        60_000,
        now + 2,
      ]);
      expect(manual.acquired).toBe(true);
    } finally {
      client.release();
    }
  });

  it("rejects client clock skew beyond authoritative server window", async () => {
    const client = await pool.connect();
    try {
      const staleClientMs = serverNowMs() - 10 * 60 * 1000;
      await expect(
        client.query(`select public.rfp_acquire_writer_session($1,$2,$3,$4,$5)`, [
          "coordinator",
          "scheduled",
          "intelligence",
          60_000,
          staleClientMs,
        ]),
      ).rejects.toThrow(/clock_skew/i);
    } finally {
      client.release();
    }
  });

  it("records auditable mutation outcomes", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        60_000,
        now,
      ]);
      const fence = Number(acquired.fence);
      await rpcJson(client, "rfp_begin_canonical_mutation", ["coordinator", "scheduled", fence, "req-audit", now + 1]);
      await rpcJson(client, "rfp_end_canonical_mutation", ["coordinator", fence, "req-audit", "committed", now + 2]);
      const { rows } = await client.query(
        `select outcome from rfp_authority.mutation_audit where request_id = $1 order by id`,
        ["req-audit"],
      );
      expect(rows.map((r) => r.outcome)).toEqual(["mutation_begin", "committed"]);
    } finally {
      client.release();
    }
  });

  it("interrupted client recovery after lease expiry allows new owner", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const first = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator",
        "scheduled",
        "intelligence",
        500,
        now,
      ]);
      const afterExpiry = now + 10_000;
      const next = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
        "coordinator-2",
        "scheduled",
        "intelligence",
        60_000,
        afterExpiry,
      ]);
      expect(next.acquired).toBe(true);
      expect(Number(next.fence)).toBeGreaterThan(Number(first.fence));
    } finally {
      client.release();
    }
  });

  it("probe RPC reports operational authority", async () => {
    const client = await pool.connect();
    try {
      const probe = await rpcJson<{ ok?: boolean }>(client, "rfp_writer_authority_probe", []);
      expect(probe.ok).toBe(true);
    } finally {
      client.release();
    }
  });

  describe("RFP-AUTH-03 administrative pause enforcement", () => {
    it("blocks intelligence and manual session acquisition while paused", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        await rpcJson(client, "rfp_set_administrative_pause", [true, now]);
        const intel = await rpcJson<{ acquired?: boolean; reason?: string }>(client, "rfp_acquire_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          60_000,
          now + 1,
        ]);
        expect(intel.acquired).not.toBe(true);
        expect(String(intel.reason)).toMatch(/administrative pause/i);
        const manual = await rpcJson<{ acquired?: boolean; reason?: string }>(client, "rfp_acquire_writer_session", [
          "human",
          "manual-window",
          "manual",
          60_000,
          now + 2,
        ]);
        expect(manual.acquired).not.toBe(true);
      } finally {
        client.release();
      }
    });

    it("blocks mutation begin when pause is imposed after session acquisition", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          60_000,
          now,
        ]);
        expect(acquired.acquired).toBe(true);
        const fence = Number(acquired.fence);
        await rpcJson(client, "rfp_set_administrative_pause", [true, now + 1]);
        const verify = await rpcJson<{ valid?: boolean; reason?: string }>(client, "rfp_verify_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          fence,
          now + 2,
        ]);
        expect(verify.valid).not.toBe(true);
        const begin = await rpcJson<{ allowed?: boolean; disposition?: string; reason?: string }>(
          client,
          "rfp_begin_canonical_mutation",
          ["coordinator", "scheduled", fence, "req-pause-mid", now + 3],
        );
        expect(begin.allowed).not.toBe(true);
        expect(begin.disposition).toBe("rejected");
        expect(String(begin.reason)).toMatch(/administrative pause/i);
        const released = await rpcJson<{ released?: boolean }>(client, "rfp_release_writer_session", [
          "coordinator",
          fence,
          now + 4,
        ]);
        expect(released.released).toBe(true);
      } finally {
        client.release();
      }
    });

    it("allows in-flight completion and reconcile while administratively paused", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          60_000,
          now,
        ]);
        const fence = Number(acquired.fence);
        const req = "req-inflight-under-pause";
        const begun = await rpcJson<{ allowed?: boolean }>(client, "rfp_begin_canonical_mutation", [
          "coordinator",
          "scheduled",
          fence,
          req,
          now + 1,
        ]);
        expect(begun.allowed).toBe(true);
        await rpcJson(client, "rfp_set_administrative_pause", [true, now + 2]);
        const verify = await rpcJson<{ valid?: boolean }>(client, "rfp_verify_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          fence,
          now + 3,
        ]);
        expect(verify.valid).toBe(true);
        const inFlight = await rpcJson<{ allowed?: boolean; disposition?: string }>(client, "rfp_begin_canonical_mutation", [
          "coordinator",
          "scheduled",
          fence,
          req,
          now + 4,
        ]);
        expect(inFlight.disposition).toBe("in_flight");
        const ended = await rpcJson<{ ok?: boolean }>(client, "rfp_end_canonical_mutation", [
          "coordinator",
          fence,
          req,
          "committed",
          now + 5,
        ]);
        expect(ended.ok).toBe(true);
        const blockedBegin = await rpcJson<{ allowed?: boolean }>(client, "rfp_begin_canonical_mutation", [
          "coordinator",
          "scheduled",
          fence,
          "req-after-pause",
          now + 6,
        ]);
        expect(blockedBegin.allowed).not.toBe(true);
      } finally {
        client.release();
      }
    });

    it("restores authorized behavior after administrative pause is cleared", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        await rpcJson(client, "rfp_set_administrative_pause", [true, now]);
        await rpcJson(client, "rfp_set_administrative_pause", [false, now + 1]);
        const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          60_000,
          now + 2,
        ]);
        expect(acquired.acquired).toBe(true);
        const fence = Number(acquired.fence);
        const granted = await rpcJson<{ allowed?: boolean; disposition?: string }>(client, "rfp_begin_canonical_mutation", [
          "coordinator",
          "scheduled",
          fence,
          "req-after-clear",
          now + 3,
        ]);
        expect(granted.allowed).toBe(true);
        expect(granted.disposition).toBe("granted");
        await rpcJson(client, "rfp_end_canonical_mutation", ["coordinator", fence, "req-after-clear", "committed", now + 4]);
        await rpcJson(client, "rfp_release_writer_session", ["coordinator", fence, now + 5]);
        const manual = await rpcJson<{ mode?: string }>(client, "rfp_effective_app_writer_mode", ["manual", now + 6]);
        expect(manual.mode).toBe("manual");
      } finally {
        client.release();
      }
    });

    it("fails closed when writer_state row is missing", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        await client.query(`delete from rfp_authority.writer_state where id = 1`);
        const acquire = await rpcJson<{ acquired?: boolean; reason?: string }>(client, "rfp_acquire_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          60_000,
          now,
        ]);
        expect(acquire.acquired).not.toBe(true);
        expect(acquire.reason).toBe("writer_state_row_missing");
        const probe = await rpcJson<{ ok?: boolean; reason?: string }>(client, "rfp_writer_authority_probe", []);
        expect(probe.ok).not.toBe(true);
        await client.query(
          `insert into rfp_authority.writer_state (id) values (1) on conflict (id) do nothing`,
        );
      } finally {
        client.release();
      }
    });

    it("evaluates lease expiry using authoritative server time", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        const acquired = await rpcJson<{ acquired?: boolean; fence?: number }>(client, "rfp_acquire_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          60_000,
          now,
        ]);
        const fence = Number(acquired.fence);
        await client.query(
          `update rfp_authority.writer_state set expires_at_ms = $1 where id = 1`,
          [now - 1000],
        );
        const verify = await rpcJson<{ valid?: boolean }>(client, "rfp_verify_writer_session", [
          "coordinator",
          "scheduled",
          "intelligence",
          fence,
          now + 1,
        ]);
        expect(verify.valid).not.toBe(true);
      } finally {
        client.release();
      }
    });
  });
});