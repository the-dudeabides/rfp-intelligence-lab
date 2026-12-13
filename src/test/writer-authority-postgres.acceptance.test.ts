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

describeHosted("RFP-RECOVERY-04 writer authority (Postgres transactional)", () => {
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
      const expiredNow = now + 5000;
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

  it("supports duplicate request replay on same inflight slot", async () => {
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
      const req = "req-replay";
      const first = await rpcJson<{ allowed?: boolean }>(client, "rfp_begin_canonical_mutation", [
        "coordinator",
        "scheduled",
        fence,
        req,
        now + 1,
      ]);
      const second = await rpcJson<{ allowed?: boolean }>(client, "rfp_begin_canonical_mutation", [
        "coordinator",
        "scheduled",
        fence,
        req,
        now + 2,
      ]);
      expect(first.allowed).toBe(true);
      expect(second.allowed).toBe(true);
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
});