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

describeHosted("RFP-DIGEST transactional delivery (Postgres)", () => {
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

  it("concurrent delivery claims: exactly one active recipient attempt", async () => {
    const now = serverNowMs();
    const [a, b] = await Promise.all([pool.connect(), pool.connect()]);
    try {
      const base = ["RUN-1", "RUN-1", "josh.hirsch@gmail.com", JSON.stringify(["RFP-A"]), "worker", now] as const;
      const [left, right] = await Promise.all([
        rpcJson<{ claimed?: boolean }>(a, "rfp_digest_delivery_claim", ["ATT-A", ...base]),
        rpcJson<{ claimed?: boolean }>(b, "rfp_digest_delivery_claim", ["ATT-B", ...base]),
      ]);
      const winners = [left, right].filter((r) => r.claimed);
      expect(winners).toHaveLength(1);
    } finally {
      a.release();
      b.release();
    }
  });

  it("rejects stale fence at lifecycle transition", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<{ claimed?: boolean; fence?: number }>(client, "rfp_digest_delivery_claim", [
        "ATT-1",
        "RUN-2",
        "RUN-2",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      expect(claim.claimed).toBe(true);
      const fence = Number(claim.fence);
      const stale = await rpcJson<{ ok?: boolean }>(client, "rfp_digest_delivery_transition", [
        "ATT-1",
        fence - 1,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      expect(stale.ok).not.toBe(true);
    } finally {
      client.release();
    }
  });

  it("successful send finalizes SENT with provider message id", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<{ claimed?: boolean; fence?: number }>(client, "rfp_digest_delivery_claim", [
        "ATT-SENT",
        "RUN-3",
        "RUN-3",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      const fence = Number(claim.fence);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-SENT",
        fence,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      const sent = await rpcJson<{ ok?: boolean }>(client, "rfp_digest_delivery_transition", [
        "ATT-SENT",
        fence,
        "SENDING",
        "SENT",
        "gmail-msg-123",
        "",
        "",
        now + 2,
      ]);
      expect(sent.ok).toBe(true);
      const row = await client.query(
        `select status, provider_message_id from rfp_authority.digest_delivery_attempt where attempt_id = $1`,
        ["ATT-SENT"],
      );
      expect(row.rows[0]?.status).toBe("SENT");
      expect(row.rows[0]?.provider_message_id).toBe("gmail-msg-123");
    } finally {
      client.release();
    }
  });

  it("quarantines ambiguous provider outcomes", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<{ fence?: number }>(client, "rfp_digest_delivery_claim", [
        "ATT-Q",
        "RUN-4",
        "RUN-4",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      const fence = Number(claim.fence);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-Q",
        fence,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      const q = await rpcJson<{ ok?: boolean }>(client, "rfp_digest_delivery_transition", [
        "ATT-Q",
        fence,
        "SENDING",
        "QUARANTINED",
        "",
        "provider_ambiguous",
        "http_502",
        now + 2,
      ]);
      expect(q.ok).toBe(true);
      const retry = await rpcJson<{ claimed?: boolean }>(client, "rfp_digest_delivery_claim", [
        "ATT-Q2",
        "RUN-4",
        "RUN-4",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now + 3,
      ]);
      expect(retry.claimed).not.toBe(true);
    } finally {
      client.release();
    }
  });

  it("allows retry after definite FAILED_RETRYABLE", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<{ fence?: number }>(client, "rfp_digest_delivery_claim", [
        "ATT-F",
        "RUN-5",
        "RUN-5",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      const fence = Number(claim.fence);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-F",
        fence,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-F",
        fence,
        "SENDING",
        "FAILED_RETRYABLE",
        "",
        "oauth_exchange_failed",
        "",
        now + 2,
      ]);
      const retry = await rpcJson<{ claimed?: boolean }>(client, "rfp_digest_delivery_claim", [
        "ATT-F2",
        "RUN-5",
        "RUN-5",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now + 3,
      ]);
      expect(retry.claimed).toBe(true);
    } finally {
      client.release();
    }
  });
});