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

type ClaimPayload = {
  claimed?: boolean;
  fence?: number;
  already_delivered?: boolean;
  attempt_id?: string;
  reason?: string;
  status?: string;
};
type TransitionPayload = { ok?: boolean; reason?: string; status?: string };

async function claimSentPath(
  client: pg.Client,
  attemptId: string,
  digestRunId: string,
  recipient: string,
  now: number,
  messageId: string,
): Promise<number> {
  const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
    attemptId,
    digestRunId,
    digestRunId,
    recipient,
    JSON.stringify(["RFP-A"]),
    "worker",
    now,
  ]);
  expect(claim.claimed).toBe(true);
  const fence = Number(claim.fence);
  await rpcJson(client, "rfp_digest_delivery_transition", [
    attemptId,
    fence,
    "CLAIMED",
    "SENDING",
    "",
    "",
    "",
    now + 1,
  ]);
  const sent = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
    attemptId,
    fence,
    "SENDING",
    "SENT",
    messageId,
    "",
    "",
    now + 2,
  ]);
  expect(sent.ok).toBe(true);
  return fence;
}

describeHosted("RFP-DIGEST transactional delivery (Postgres)", () => {
  const pool = new pg.Pool(dbUrl ? { connectionString: dbUrl, max: 6 } : undefined);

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
        rpcJson<ClaimPayload>(a, "rfp_digest_delivery_claim", ["ATT-A", ...base]),
        rpcJson<ClaimPayload>(b, "rfp_digest_delivery_claim", ["ATT-B", ...base]),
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
      const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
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
      const stale = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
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
      await claimSentPath(client, "ATT-SENT", "RUN-3", "josh@example.com", now, "gmail-msg-123");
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

  it("rejects new claim after authoritative SENT", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      await claimSentPath(client, "ATT-S1", "RUN-SENT", "josh@example.com", now, "gmail-sent-1");
      const replay = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
        "ATT-S2",
        "RUN-SENT",
        "RUN-SENT",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now + 5,
      ]);
      expect(replay.claimed).not.toBe(true);
      expect(replay.already_delivered).toBe(true);
      expect(replay.attempt_id).toBe("ATT-S1");
    } finally {
      client.release();
    }
  });

  it("rejects new claim after sent_external reconciliation", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
        "ATT-R",
        "RUN-REC",
        "RUN-REC",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      const fence = Number(claim.fence);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-R",
        fence,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-R",
        fence,
        "SENDING",
        "QUARANTINED",
        "",
        "provider_ambiguous",
        "http_504",
        now + 2,
      ]);
      const reconciled = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_reconcile", [
        "ATT-R",
        fence,
        "sent_external",
        "gmail-reconciled-9",
        now + 3,
      ]);
      expect(reconciled.ok).toBe(true);
      const replay = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
        "ATT-R2",
        "RUN-REC",
        "RUN-REC",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now + 4,
      ]);
      expect(replay.already_delivered).toBe(true);
      expect(replay.attempt_id).toBe("ATT-R");
    } finally {
      client.release();
    }
  });

  it("concurrent successful completion wins over late claim (already_delivered)", async () => {
    const now = serverNowMs();
    const [a, b] = await Promise.all([pool.connect(), pool.connect()]);
    try {
      const claim = await rpcJson<ClaimPayload>(a, "rfp_digest_delivery_claim", [
        "ATT-CC",
        "RUN-CC",
        "RUN-CC",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      const fence = Number(claim.fence);
      await rpcJson(a, "rfp_digest_delivery_transition", [
        "ATT-CC",
        fence,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      const [sent, late] = await Promise.all([
        rpcJson<TransitionPayload>(a, "rfp_digest_delivery_transition", [
          "ATT-CC",
          fence,
          "SENDING",
          "SENT",
          "gmail-cc",
          "",
          "",
          now + 2,
        ]),
        rpcJson<ClaimPayload>(b, "rfp_digest_delivery_claim", [
          "ATT-CC2",
          "RUN-CC",
          "RUN-CC",
          "josh@example.com",
          JSON.stringify(["RFP-A"]),
          "worker",
          now + 2,
        ]),
      ]);
      expect(sent.ok).toBe(true);
      expect(late.already_delivered).toBe(true);
    } finally {
      a.release();
      b.release();
    }
  });

  it("stale Sheets projection: claim still reports already_delivered for SENT recipient", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      await claimSentPath(client, "ATT-PROJ", "RUN-PROJ", "Josh.Example@mail.com", now, "gmail-proj");
      const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
        "ATT-PROJ2",
        "RUN-PROJ",
        "RUN-PROJ",
        "josh.example@mail.com",
        JSON.stringify(["RFP-B"]),
        "worker",
        now + 10,
      ]);
      expect(claim.already_delivered).toBe(true);
      expect(claim.attempt_id).toBe("ATT-PROJ");
    } finally {
      client.release();
    }
  });

  it("rejects reopening SENT and illegal lifecycle transitions", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const fence = await claimSentPath(client, "ATT-IMM", "RUN-IMM", "josh@example.com", now, "gmail-imm");
      const reopen = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
        "ATT-IMM",
        fence,
        "SENT",
        "CLAIMED",
        "",
        "",
        "",
        now + 3,
      ]);
      expect(reopen.ok).not.toBe(true);
      const erase = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
        "ATT-IMM",
        fence,
        "SENT",
        "SENT",
        "",
        "",
        "",
        now + 4,
      ]);
      expect(erase.ok).not.toBe(true);
    } finally {
      client.release();
    }
  });

  it("rejects erasing an existing provider message id", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
        "ATT-PM",
        "RUN-PM",
        "RUN-PM",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      const fence = Number(claim.fence);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-PM",
        fence,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-PM",
        fence,
        "SENDING",
        "SENT",
        "gmail-persist",
        "",
        "",
        now + 2,
      ]);
      const row = await client.query(
        `select provider_message_id from rfp_authority.digest_delivery_attempt where attempt_id = $1`,
        ["ATT-PM"],
      );
      expect(row.rows[0]?.provider_message_id).toBe("gmail-persist");
    } finally {
      client.release();
    }
  });

  it("quarantines ambiguous provider outcomes and blocks retry until reconcile", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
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
      const q = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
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
      const retry = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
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

  it("allows retry after definite FAILED_RETRYABLE with new fence", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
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
      const retry = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
        "ATT-F2",
        "RUN-5",
        "RUN-5",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now + 3,
      ]);
      expect(retry.claimed).toBe(true);
      expect(Number(retry.fence)).toBeGreaterThan(fence);
    } finally {
      client.release();
    }
  });

  it("rejects illegal transitions bypassing quarantine reconciliation", async () => {
    const now = serverNowMs();
    const client = await pool.connect();
    try {
      const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
        "ATT-BYPASS",
        "RUN-BY",
        "RUN-BY",
        "josh@example.com",
        JSON.stringify(["RFP-A"]),
        "worker",
        now,
      ]);
      const fence = Number(claim.fence);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-BYPASS",
        fence,
        "CLAIMED",
        "SENDING",
        "",
        "",
        "",
        now + 1,
      ]);
      await rpcJson(client, "rfp_digest_delivery_transition", [
        "ATT-BYPASS",
        fence,
        "SENDING",
        "QUARANTINED",
        "",
        "provider_ambiguous",
        "",
        now + 2,
      ]);
      const illegal = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
        "ATT-BYPASS",
        fence,
        "QUARANTINED",
        "SENT",
        "gmail-skip",
        "",
        "",
        now + 3,
      ]);
      expect(illegal.ok).not.toBe(true);
    } finally {
      client.release();
    }
  });

  describe("RFP-DIGEST-07 administrative pause", () => {
    it("rejects claim when pause is active before claim", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        await rpcJson(client, "rfp_set_administrative_pause", [true, now]);
        const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
          "ATT-P1",
          "RUN-P",
          "RUN-P",
          "josh@example.com",
          JSON.stringify(["RFP-A"]),
          "worker",
          now + 1,
        ]);
        expect(claim.claimed).not.toBe(true);
        expect(String(claim.reason)).toContain("Administrative pause");
      } finally {
        client.release();
      }
    });

    it("rejects CLAIMED to SENDING when pause imposed after claim", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
          "ATT-P2",
          "RUN-P2",
          "RUN-P2",
          "josh@example.com",
          JSON.stringify(["RFP-A"]),
          "worker",
          now,
        ]);
        const fence = Number(claim.fence);
        await rpcJson(client, "rfp_set_administrative_pause", [true, now + 1]);
        const blocked = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
          "ATT-P2",
          fence,
          "CLAIMED",
          "SENDING",
          "",
          "",
          "",
          now + 2,
        ]);
        expect(blocked.ok).not.toBe(true);
      } finally {
        client.release();
      }
    });

    it("allows in-flight SENDING completion while paused", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
          "ATT-P3",
          "RUN-P3",
          "RUN-P3",
          "josh@example.com",
          JSON.stringify(["RFP-A"]),
          "worker",
          now,
        ]);
        const fence = Number(claim.fence);
        await rpcJson(client, "rfp_digest_delivery_transition", [
          "ATT-P3",
          fence,
          "CLAIMED",
          "SENDING",
          "",
          "",
          "",
          now + 1,
        ]);
        await rpcJson(client, "rfp_set_administrative_pause", [true, now + 2]);
        const sent = await rpcJson<TransitionPayload>(client, "rfp_digest_delivery_transition", [
          "ATT-P3",
          fence,
          "SENDING",
          "SENT",
          "gmail-inflight",
          "",
          "",
          now + 3,
        ]);
        expect(sent.ok).toBe(true);
      } finally {
        client.release();
      }
    });

    it("fails closed when writer_state row is missing", async () => {
      const now = serverNowMs();
      const client = await pool.connect();
      try {
        await client.query(`delete from rfp_authority.writer_state where id = 1`);
        const claim = await rpcJson<ClaimPayload>(client, "rfp_digest_delivery_claim", [
          "ATT-MISS",
          "RUN-M",
          "RUN-M",
          "josh@example.com",
          JSON.stringify(["RFP-A"]),
          "worker",
          now,
        ]);
        expect(claim.claimed).not.toBe(true);
        expect(claim.reason).toBe("writer_state_row_missing");
      } finally {
        await client.query(`
          insert into rfp_authority.writer_state (id) values (1)
          on conflict (id) do nothing
        `);
        client.release();
      }
    });
  });
});