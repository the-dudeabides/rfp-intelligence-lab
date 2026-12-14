import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import {
  applyWriterAuthorityMigrations,
  resetWriterAuthorityState,
  rpcJson,
  writerAuthorityDatabaseUrl,
} from "./writer-authority-postgres.harness";

const dbUrl = writerAuthorityDatabaseUrl();
const describeHosted = dbUrl ? describe : describe.skip;

type ClaimPayload = {
  claimed?: boolean;
  already_completed?: boolean;
  conflict?: boolean;
  disposition?: string;
  intake_id?: string;
  fence?: number;
  sheets_projection?: string;
  worker_owner?: string;
  reason?: string;
  quarantined?: boolean;
};

describeHosted("RFP-ACTIVATION-01C discovery intake (Postgres)", () => {
  const pool = new pg.Pool(dbUrl ? { connectionString: dbUrl, max: 4 } : undefined);

  beforeAll(async () => {
    const client = await pool.connect();
    try {
      await applyWriterAuthorityMigrations(client);
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  beforeEach(async () => {
    const client = await pool.connect();
    try {
      await resetWriterAuthorityState(client);
    } finally {
      client.release();
    }
  });

  it("concurrent identical intake claims on independent connections: one execution grant", async () => {
    const now = Date.now();
    const [leftClient, rightClient] = await Promise.all([pool.connect(), pool.connect()]);
    try {
      const [left, right] = await Promise.all([
        rpcJson<ClaimPayload>(leftClient, "rfp_discovery_intake_claim", [
          "RFP-RUN-PG-01",
          "req-pg-001",
          "digest-abc",
          "worker-a",
          now,
        ]),
        rpcJson<ClaimPayload>(rightClient, "rfp_discovery_intake_claim", [
          "RFP-RUN-PG-01",
          "req-pg-001",
          "digest-abc",
          "worker-b",
          now,
        ]),
      ]);
      const grants = [left, right].filter((r) => r.disposition === "execution_grant");
      expect(grants).toHaveLength(1);
      const inFlight = [left, right].filter((r) => r.disposition === "in_flight" || r.disposition === "execution_grant");
      expect(inFlight.length).toBeGreaterThanOrEqual(1);
    } finally {
      leftClient.release();
      rightClient.release();
    }
  });

  it("rejects conflicting digest for same identity", async () => {
    const now = Date.now();
    const client = await pool.connect();
    try {
      const first = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-CF",
        "req-pg-cf",
        "digest-one",
        "test",
        now,
      ]);
      expect(first.disposition).toBe("execution_grant");
      const conflict = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-CF",
        "req-pg-cf",
        "digest-two",
        "test",
        now + 1,
      ]);
      expect(conflict.conflict).toBe(true);
    } finally {
      client.release();
    }
  });

  it("CLAIMED replay by different worker does not grant sheets projection", async () => {
    const now = Date.now();
    const client = await pool.connect();
    try {
      const first = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-HOLD",
        "req-pg-hold",
        "digest-hold",
        "holder-a",
        now,
      ]);
      expect(first.sheets_projection).toBe("grant");
      const second = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-HOLD",
        "req-pg-hold",
        "digest-hold",
        "holder-b",
        now + 1,
      ]);
      expect(second.claimed).not.toBe(true);
      expect(second.disposition).toBe("in_flight");
    } finally {
      client.release();
    }
  });

  it("quarantined claims require fenced recovery before re-execution", async () => {
    const now = Date.now();
    const client = await pool.connect();
    try {
      const granted = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-Q",
        "req-pg-q",
        "digest-q",
        "recovery-worker",
        now,
      ]);
      expect(granted.disposition).toBe("execution_grant");
      await rpcJson(client, "rfp_discovery_intake_transition", [
        `${granted.intake_id}`,
        granted.fence,
        "CLAIMED",
        "QUARANTINED",
        "",
        "test_quarantine",
        now + 1,
      ]);
      const replay = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-Q",
        "req-pg-q",
        "digest-q",
        "recovery-worker",
        now + 2,
      ]);
      expect(replay.quarantined).toBe(true);
      const recovered = await rpcJson<{ ok?: boolean; disposition?: string; fence?: number }>(
        client,
        "rfp_discovery_intake_recover",
        ["RFP-RUN-PG-Q:req-pg-q", "digest-q", "recovery-worker", granted.fence, now + 3],
      );
      expect(recovered.ok).toBe(true);
      expect(recovered.disposition).toBe("execution_grant");
      expect(Number(recovered.fence)).toBe(Number(granted.fence) + 1);
    } finally {
      client.release();
    }
  });

  it("unauthorized database roles cannot execute privileged intake RPCs", async () => {
    const client = await pool.connect();
    try {
      await client.query("set role anon");
      await expect(
        client.query(`select public.rfp_discovery_intake_claim($1, $2, $3, $4, $5)`, [
          "RFP-RUN-ANON",
          "req-anon",
          "d",
          "w",
          Date.now(),
        ]),
      ).rejects.toThrow();
    } finally {
      await client.query("reset role");
      client.release();
    }
  });
});