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
  intake_id?: string;
  fence?: number;
  needs_sheets?: boolean;
  reason?: string;
};

describeHosted("RFP-ACTIVATION-01B discovery intake (Postgres)", () => {
  let client: pg.Client;

  beforeAll(async () => {
    client = new pg.Client({ connectionString: dbUrl! });
    await client.connect();
    await applyWriterAuthorityMigrations(client);
  });

  afterAll(async () => {
    await client.end();
  });

  beforeEach(async () => {
    await resetWriterAuthorityState(client);
  });

  it("concurrent identical intake claims: exactly one holder", async () => {
    const now = Date.now();
    const [left, right] = await Promise.all([
      rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-01",
        "req-pg-001",
        "digest-abc",
        "A",
        now,
      ]),
      rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
        "RFP-RUN-PG-01",
        "req-pg-001",
        "digest-abc",
        "B",
        now,
      ]),
    ]);
    const winners = [left, right].filter((r) => r.claimed === true);
    expect(winners).toHaveLength(1);
  });

  it("rejects conflicting digest for same identity", async () => {
    const now = Date.now();
    const first = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
      "RFP-RUN-PG-CF",
      "req-pg-cf",
      "digest-one",
      "test",
      now,
    ]);
    expect(first.claimed).toBe(true);
    const conflict = await rpcJson<ClaimPayload>(client, "rfp_discovery_intake_claim", [
      "RFP-RUN-PG-CF",
      "req-pg-cf",
      "digest-two",
      "test",
      now + 1,
    ]);
    expect(conflict.conflict).toBe(true);
  });
});