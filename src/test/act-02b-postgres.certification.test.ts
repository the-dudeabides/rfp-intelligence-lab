/**
 * ACT-02B — independent-connection Postgres concurrency certification.
 * Non-destructive: does not call resetWriterAuthorityState or truncate authority tables.
 */
// @ts-nocheck — RPC payloads are dynamic JSON from Postgres functions.
import { afterAll, describe, expect, it } from "vitest";
import pg from "pg";
import { rpcJson, serverNowMs, acceptanceWriterAuthorityDatabaseUrl } from "./writer-authority-postgres.harness";

const EXPECTED_PROJECT_REF = "pcccjzfiidkulktblqmr";
const RUN_TAG = `ACT-02B-${new Date().toISOString().replace(/[:.]/g, "-")}`;

export type Act02bEvidence = {
  runTag: string;
  startedAt: string;
  completedAt?: string;
  database: {
    host: string;
    projectRefOk: boolean;
    probe?: Record<string, unknown>;
    writerStatePauseBefore?: boolean;
    writerStatePauseAfter?: boolean;
  };
  connections: { leftPid: number; rightPid: number; distinctPids: boolean };
  scenarios: Act02bScenario[];
  restore: { administrativePauseRestored: boolean; note?: string };
  pauseHandling?: { before: boolean; clearedForConcurrency: boolean };
};

export type Act02bScenario = {
  id: string;
  title: string;
  passed: boolean;
  leftPid?: number;
  rightPid?: number;
  events: Act02bEvent[];
  assertions: { label: string; ok: boolean; detail?: string }[];
};

export type Act02bEvent = {
  at: string;
  connection: "left" | "right" | "solo";
  pid?: number;
  phase: string;
  lockWaitMs?: number;
  payload?: Record<string, unknown>;
};

const dbUrl = process.env.npm_lifecycle_event === "test:act-02b:postgres" || process.env.RFP_ACT_02B_CERTIFY === "true"
  ? acceptanceWriterAuthorityDatabaseUrl() : null;
const describeAct02b = dbUrl ? describe : describe.skip;

function hostProjectRef(url: string): string {
  try {
    const u = new URL(url.replace(/^postgresql:/, "http:"));
    const host = u.hostname;
    const user = decodeURIComponent(u.username || "");
    if (host.includes(EXPECTED_PROJECT_REF)) return EXPECTED_PROJECT_REF;
    if (user.includes(EXPECTED_PROJECT_REF)) return EXPECTED_PROJECT_REF;
    return "";
  } catch {
    return "";
  }
}

async function backendPid(client: pg.Client): Promise<number> {
  const { rows } = await client.query(`select pg_backend_pid() as pid`);
  return Number(rows[0]?.pid);
}

async function overlappingIntakeClaims(
  left: pg.Client,
  right: pg.Client,
  args: [string, string, string, string, string, number],
): Promise<{
  leftResult: Record<string, unknown>;
  rightResult: Record<string, unknown>;
  events: Act02bEvent[];
}> {
  const events: Act02bEvent[] = [];
  const [runId, reqId, digest, workerA, workerB, now] = args;
  const lockKey = `act02b-intake-${runId}-${reqId}`;

  await left.query("begin");
  await left.query(`select pg_advisory_xact_lock(hashtext($1))`, [lockKey]);
  await left.query(
    `select intake_id from rfp_authority.discovery_intake_claim
     where discovery_run_id = $1 and request_id = $2 for update`,
    [runId, reqId],
  ).catch(() => undefined);

  const rightPromise = rpcJson<Record<string, unknown>>(right, "rfp_discovery_intake_claim", [
    runId,
    reqId,
    digest,
    workerB,
    now,
  ]);
  await new Promise((r) => setTimeout(r, 35));
  const leftResult = await rpcJson<Record<string, unknown>>(left, "rfp_discovery_intake_claim", [
    runId,
    reqId,
    digest,
    workerA,
    now,
  ]);
  await left.query("commit");
  const rightResult = await rightPromise;
  const leftPid = await backendPid(left);
  const rightPid = await backendPid(right);
  events.push(
    { at: new Date().toISOString(), connection: "left", pid: leftPid, phase: "intake_claim", payload: leftResult },
    { at: new Date().toISOString(), connection: "right", pid: rightPid, phase: "intake_claim", payload: rightResult },
  );
  return { leftResult, rightResult, events };
}

export const act02bEvidence: Act02bEvidence = {
  runTag: RUN_TAG,
  startedAt: new Date().toISOString(),
  database: { host: "", projectRefOk: false },
  connections: { leftPid: 0, rightPid: 0, distinctPids: false },
  scenarios: [],
  restore: { administrativePauseRestored: false },
};

describeAct02b("ACT-02B Postgres concurrency certification", () => {
  const pool = new pg.Pool(dbUrl ? { connectionString: dbUrl, max: 4 } : undefined);

  afterAll(async () => {
    act02bEvidence.completedAt = new Date().toISOString();
    if (typeof process !== "undefined") {
      process.stdout.write(`\n__ACT02B_JSON__${JSON.stringify(act02bEvidence)}__END__\n`);
    }
    await pool.end();
  }, 30_000);

  it(
    "runs full ACT-02B matrix on independent connections",
    async () => {
    expect(dbUrl).toBeTruthy();
    const u = dbUrl as string;
    act02bEvidence.database.host = new URL(u.replace(/^postgresql:/, "http:")).hostname;
    act02bEvidence.database.projectRefOk = hostProjectRef(u) === EXPECTED_PROJECT_REF;
    expect(act02bEvidence.database.projectRefOk).toBe(true);

    const solo = await pool.connect();
    let pauseBefore = false;
    try {
      const probe = await rpcJson<Record<string, unknown>>(solo, "rfp_writer_authority_probe", []);
      act02bEvidence.database.probe = probe;
      expect(probe.ok).toBe(true);

      const { rows } = await solo.query(
        `select administrative_pause from rfp_authority.writer_state where id = 1`,
      );
      pauseBefore = Boolean(rows[0]?.administrative_pause);
      act02bEvidence.database.writerStatePauseBefore = pauseBefore;
      if (pauseBefore) {
        await rpcJson(solo, "rfp_set_administrative_pause", [false, serverNowMs()]);
        act02bEvidence.pauseHandling = { before: true, clearedForConcurrency: true };
      } else {
        act02bEvidence.pauseHandling = { before: false, clearedForConcurrency: false };
      }
      const active = await solo.query<{
        mode: string;
        owner: string;
        fence: string;
        expires_at_ms: string;
      }>(`select mode, owner, fence::text, expires_at_ms::text from rfp_authority.writer_state where id = 1`);
      const row = active.rows[0];
      const activeNow = serverNowMs();
      if (
        row &&
        (row.mode === "intelligence" || row.mode === "manual") &&
        Number(row.expires_at_ms) > activeNow &&
        row.owner
      ) {
        await rpcJson(solo, "rfp_release_writer_session", [row.owner, Number(row.fence), activeNow]);
      }
    } finally {
      solo.release();
    }

    const [left, right] = await Promise.all([pool.connect(), pool.connect()]);
    const leftPid = await backendPid(left);
    const rightPid = await backendPid(right);
    act02bEvidence.connections = { leftPid, rightPid, distinctPids: leftPid !== rightPid };
    expect(leftPid).not.toBe(rightPid);

    const now = serverNowMs();
    const ttl = 60_000;

    try {
    // 1 — concurrent writer exclusion
    {
      const scenario: Act02bScenario = {
        id: "ACT-02B-01",
        title: "Concurrent writer exclusion (overlapping acquire)",
        passed: false,
        leftPid,
        rightPid,
        events: [],
        assertions: [],
      };
      const ownerA = `coord-act02b-${RUN_TAG}-a`;
      const ownerB = `coord-act02b-${RUN_TAG}-b`;
      const acquireAt = serverNowMs();
      scenario.events.push({
        at: new Date().toISOString(),
        connection: "left",
        pid: leftPid,
        phase: "parallel_acquire_start",
      });
      const [leftResult, rightResult] = await Promise.all([
        rpcJson<Record<string, unknown>>(left, "rfp_acquire_writer_session", [
          ownerA,
          "win-a",
          "intelligence",
          ttl,
          acquireAt,
        ]),
        rpcJson<Record<string, unknown>>(right, "rfp_acquire_writer_session", [
          ownerB,
          "win-b",
          "intelligence",
          ttl,
          acquireAt,
        ]),
      ]);
      scenario.events.push(
        {
          at: new Date().toISOString(),
          connection: "left",
          pid: leftPid,
          phase: "parallel_acquire_complete",
          payload: leftResult,
        },
        {
          at: new Date().toISOString(),
          connection: "right",
          pid: rightPid,
          phase: "parallel_acquire_complete",
          payload: rightResult,
        },
      );
      const winners = [leftResult, rightResult].filter((r) => r.acquired === true);
      const losers = [leftResult, rightResult].filter((r) => r.acquired !== true);
      scenario.assertions.push({
        label: "exactly one execution grant (acquired)",
        ok: winners.length === 1,
        detail: `winners=${winners.length}`,
      });
      scenario.assertions.push({
        label: "loser rejected with held-by-other or in-flight reason",
        ok:
          losers.length === 1 &&
          typeof losers[0]?.reason === "string" &&
          /held|another owner|in flight|pause/i.test(String(losers[0]?.reason)),
      });
      scenario.assertions.push({
        label: "distinct backend sessions participated",
        ok: leftPid !== rightPid,
      });
      scenario.passed = scenario.assertions.every((a) => a.ok);
      act02bEvidence.scenarios.push(scenario);
      expect(winners).toHaveLength(1);
      const winnerSide = leftResult.acquired === true ? ownerA : ownerB;
      const winnerFence = winners[0]!.fence;
      await rpcJson(leftResult.acquired === true ? left : right, "rfp_release_writer_session", [
        winnerSide,
        winnerFence,
        serverNowMs(),
      ]);
    }

    // 2 — concurrent identical intake claims
    {
      const runId = `RFP-${RUN_TAG}-CLAIM`;
      const reqId = "req-concurrent-claim";
      const digest = `digest-${RUN_TAG}`;
      const scenario: Act02bScenario = {
        id: "ACT-02B-02",
        title: "Concurrent identical intake claims",
        passed: false,
        leftPid,
        rightPid,
        events: [],
        assertions: [],
      };
      const { leftResult, rightResult, events } = await overlappingIntakeClaims(left, right, [
        runId,
        reqId,
        digest,
        "worker-a",
        "worker-b",
        now,
      ]);
      scenario.events = events;
      const grants = [leftResult, rightResult].filter((r) => r.disposition === "execution_grant");
      scenario.assertions.push({
        label: "exactly one execution_grant",
        ok: grants.length === 1,
        detail: JSON.stringify([leftResult.disposition, rightResult.disposition]),
      });
      scenario.passed = scenario.assertions.every((a) => a.ok);
      act02bEvidence.scenarios.push(scenario);
      expect(grants).toHaveLength(1);
    }

    // 3 — conflicting payload rejection
    {
      const runId = `RFP-${RUN_TAG}-CF`;
      const reqId = "req-conflict";
      const scenario: Act02bScenario = {
        id: "ACT-02B-03",
        title: "Conflicting payload rejection",
        passed: false,
        events: [],
        assertions: [],
      };
      const grant = await rpcJson<Record<string, unknown>>(left, "rfp_discovery_intake_claim", [
        runId,
        reqId,
        "digest-one",
        "worker-cf",
        now + 10,
      ]);
      const conflict = await rpcJson<Record<string, unknown>>(right, "rfp_discovery_intake_claim", [
        runId,
        reqId,
        "digest-two",
        "worker-cf",
        now + 11,
      ]);
      scenario.events.push(
        { at: new Date().toISOString(), connection: "left", pid: leftPid, phase: "first_claim", payload: grant },
        { at: new Date().toISOString(), connection: "right", pid: rightPid, phase: "conflict_claim", payload: conflict },
      );
      scenario.assertions.push(
        { label: "first grant", ok: grant.disposition === "execution_grant" },
        { label: "conflict flagged", ok: conflict.conflict === true },
      );
      scenario.passed = scenario.assertions.every((a) => a.ok);
      act02bEvidence.scenarios.push(scenario);
      expect(conflict.conflict).toBe(true);
    }

    // 4 — concurrent quarantine recovery (one succeeds)
    {
      const runId = `RFP-${RUN_TAG}-QR`;
      const reqId = "req-quarantine";
      const digest = `digest-q-${RUN_TAG}`;
      const scenario: Act02bScenario = {
        id: "ACT-02B-04",
        title: "Concurrent quarantine recovery",
        passed: false,
        events: [],
        assertions: [],
      };
      const granted = await rpcJson<Record<string, unknown>>(left, "rfp_discovery_intake_claim", [
        runId,
        reqId,
        digest,
        "recovery-worker",
        now + 20,
      ]);
      const intakeId = `${granted.intake_id}`;
      const fence = Number(granted.fence);
      await rpcJson(left, "rfp_discovery_intake_transition", [
        intakeId,
        fence,
        "CLAIMED",
        "QUARANTINED",
        "",
        "act02b_quarantine",
        now + 21,
      ]);

      const recoverAt = now + 22;
      const [recoverLeft, recoverRightResult] = await Promise.all([
        rpcJson<Record<string, unknown>>(left, "rfp_discovery_intake_recover", [
          intakeId,
          digest,
          "recovery-worker",
          fence,
          recoverAt,
        ]),
        rpcJson<Record<string, unknown>>(right, "rfp_discovery_intake_recover", [
          intakeId,
          digest,
          "recovery-worker",
          fence,
          recoverAt,
        ]),
      ]);
      scenario.events.push(
        { at: new Date().toISOString(), connection: "left", pid: leftPid, phase: "recover", payload: recoverLeft },
        { at: new Date().toISOString(), connection: "right", pid: rightPid, phase: "recover", payload: recoverRightResult },
      );
      const okCount = [recoverLeft, recoverRightResult].filter((r) => r.ok === true).length;
      scenario.assertions.push(
        { label: "exactly one fenced recovery ok", ok: okCount === 1, detail: `okCount=${okCount}` },
        {
          label: "successful recovery bumps fence",
          ok: okCount === 1 && Number([recoverLeft, recoverRightResult].find((r) => r.ok)?.fence) === fence + 1,
        },
      );
      scenario.passed = scenario.assertions.every((a) => a.ok);
      act02bEvidence.scenarios.push(scenario);
      expect(okCount).toBe(1);
    }

    // 5 — stale worker fence rejection
    {
      const scenario: Act02bScenario = {
        id: "ACT-02B-05",
        title: "Stale worker fence rejection",
        passed: false,
        events: [],
        assertions: [],
      };
      const acquired = await rpcJson<Record<string, unknown>>(left, "rfp_acquire_writer_session", [
        `coord-act02b-stale-${RUN_TAG}`,
        "scheduled",
        "intelligence",
        ttl,
        now + 30,
      ]);
      const fence = Number(acquired.fence);
      const stale = await rpcJson<Record<string, unknown>>(right, "rfp_begin_canonical_mutation", [
        `coord-act02b-stale-${RUN_TAG}`,
        "scheduled",
        fence - 1,
        `req-stale-${RUN_TAG}`,
        now + 31,
      ]);
      scenario.events.push(
        { at: new Date().toISOString(), connection: "left", pid: leftPid, phase: "acquire", payload: acquired },
        { at: new Date().toISOString(), connection: "right", pid: rightPid, phase: "stale_begin", payload: stale },
      );
      scenario.assertions.push({ label: "stale begin blocked", ok: stale.allowed !== true });
      scenario.passed = scenario.assertions.every((a) => a.ok);
      act02bEvidence.scenarios.push(scenario);
      expect(stale.allowed).not.toBe(true);
      await rpcJson(left, "rfp_release_writer_session", [`coord-act02b-stale-${RUN_TAG}`, fence, now + 32]);
    }

    // 6 — administrative pause enforcement
    {
      const scenario: Act02bScenario = {
        id: "ACT-02B-06",
        title: "Administrative pause enforcement",
        passed: false,
        events: [],
        assertions: [],
      };
      await rpcJson(left, "rfp_set_administrative_pause", [true, now + 40]);
      const blocked = await rpcJson<Record<string, unknown>>(right, "rfp_acquire_writer_session", [
        `coord-act02b-pause-${RUN_TAG}`,
        "scheduled",
        "intelligence",
        ttl,
        now + 41,
      ]);
      scenario.events.push(
        { at: new Date().toISOString(), connection: "left", pid: leftPid, phase: "pause_set" },
        { at: new Date().toISOString(), connection: "right", pid: rightPid, phase: "acquire_under_pause", payload: blocked },
      );
      scenario.assertions.push({
        label: "acquire blocked under pause",
        ok: blocked.acquired !== true && String(blocked.reason).toLowerCase().includes("administrative pause"),
      });
      scenario.passed = scenario.assertions.every((a) => a.ok);
      act02bEvidence.scenarios.push(scenario);
      expect(blocked.acquired).not.toBe(true);
    }
    } finally {
      await left.query("rollback").catch(() => undefined);
      await right.query("rollback").catch(() => undefined);
      left.release();
      right.release();
    }

    // Acceptance posture: leave administrative pause enabled after certification.
    const restoreClient = await pool.connect();
    try {
      await rpcJson(restoreClient, "rfp_set_administrative_pause", [true, serverNowMs()]);
      const { rows } = await restoreClient.query(
        `select administrative_pause from rfp_authority.writer_state where id = 1`,
      );
      act02bEvidence.database.writerStatePauseAfter = Boolean(rows[0]?.administrative_pause);
      act02bEvidence.restore.administrativePauseRestored =
        act02bEvidence.database.writerStatePauseAfter === true;
      act02bEvidence.restore.note = `administrative_pause before=${pauseBefore}; after certification enforced pause=true`;
      expect(act02bEvidence.database.writerStatePauseAfter).toBe(true);
    } finally {
      restoreClient.release();
    }
  },
    120_000,
  );
});