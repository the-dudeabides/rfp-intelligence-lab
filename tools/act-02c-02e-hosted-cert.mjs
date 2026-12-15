/**
 * ACT-02C–02E hosted acceptance runner (acceptance Supabase + Vercel preview alias).
 * Reads secrets from environment only — never logs bearer tokens or connection strings.
 *
 * Required env:
 *   RFP_APPLICATION_ORIGIN — branch preview alias (https://…vercel.app)
 *   RFP_DISCOVERY_INTAKE_SECRET, RFP_COORDINATOR_SECRET
 *   RFP_WRITER_AUTHORITY_DATABASE_URL — acceptance pooler
 *   Machine Sheets access is tested through the preview; independent workbook readback is required separately.
 *
 * Optional:
 *   VERCEL_OIDC_TOKEN, VERCEL_PROTECTION_BYPASS, or authorized `vercel curl`
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import pg from "pg";

const ORIGIN = (process.env.RFP_APPLICATION_ORIGIN || "").replace(/\/$/, "");
const INTAKE = process.env.RFP_DISCOVERY_INTAKE_SECRET || "";
const COORD = process.env.RFP_COORDINATOR_SECRET || "";
const DB_URL = process.env.RFP_WRITER_AUTHORITY_DATABASE_URL || "";
const EXPECTED_ORIGIN = "https://rfp-intelligence-lab-git-feat-rfp-activa-66c3e4-joshhirsch-7930.vercel.app";
const EXPECTED_STAGE_ID = "1oJL_Jeq5VeqGzTWJtXJdBxzwo-xPg-17epJlfw1s_k0";
const FIXTURE = "ACT-02D-SIM-001";
const RUN_TAG = `ACT-02C02E-${new Date().toISOString().replace(/[:.]/g, "-")}`;

const AUTH_TABLES = [
  "rfp_authority.writer_state",
  "rfp_authority.discovery_intake_claim",
  "rfp_authority.mutation_audit",
  "rfp_authority.digest_delivery_attempt",
];

function fail(msg) {
  throw new Error(`[${RUN_TAG}] FAIL: ${msg}`);
}

function redactBody(text) {
  return text.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
}

async function authorityFingerprints(client) {
  const out = {};
  for (const table of AUTH_TABLES) {
    const countRes = await client.query(`select count(*)::text as c from ${table}`);
    const count = countRes.rows[0]?.c ?? "0";
    const rowsRes = await client.query(`select to_jsonb(t) as row from ${table} t order by 1`);
    const payload = JSON.stringify(rowsRes.rows.map((r) => r.row));
    const md5 = createHash("md5").update(payload).digest("hex");
    out[table] = { count, md5 };
  }
  return out;
}

function vercelCurl(path, { method = "GET", bearer, body } = {}) {
  if (!ORIGIN) fail("RFP_APPLICATION_ORIGIN unset");
  const deployment = ORIGIN.replace(/^https:\/\//, "");
  let curlCmd = "npx";
  let curlArgs = ["vercel", "curl", path, "--deployment", deployment, "--scope", "joshhirsch-7930", "--yes"];
  if (process.platform === "win32") {
    // Invoke the JS CLI rather than a .cmd shim (execFileSync cannot run it directly).
    const shims = execFileSync("where.exe", ["vercel.cmd"], { encoding: "utf8" }).trim().split(/\r?\n/);
    const entry = shims.map(p => join(dirname(p), "node_modules", "vercel", "dist", "index.js")).find(existsSync);
    if (!entry) fail("Vercel CLI JS entry not found; install the CLI globally or use an authorized preview bypass");
    curlCmd = process.execPath;
    curlArgs = [entry, ...curlArgs.slice(1)];
  }
  if (process.env.VERCEL_PROTECTION_BYPASS) {
    curlArgs.push("--protection-bypass", process.env.VERCEL_PROTECTION_BYPASS);
  }
  curlArgs.push("--", "--silent", "--show-error", "-w", "\\nHTTP_CODE:%{http_code}");
  if (method !== "GET") curlArgs.push("--request", method);
  if (bearer) curlArgs.push("--header", `Authorization: Bearer ${bearer}`);
  if (body !== undefined) {
    curlArgs.push("--header", "Content-Type: application/json", "--data-binary", JSON.stringify(body));
  }

  const env = { ...process.env };
  if (process.env.VERCEL_OIDC_TOKEN) env.VERCEL_OIDC_TOKEN = process.env.VERCEL_OIDC_TOKEN;
  if (process.env.VERCEL_TOKEN) env.VERCEL_TOKEN = process.env.VERCEL_TOKEN;

  try {
    const raw = execFileSync(curlCmd, curlArgs, { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"], timeout: 45000 });
    const m = raw.match(/HTTP_CODE:(\d+)\s*$/);
    const status = m ? Number(m[1]) : 0;
    const bodyOut = raw.replace(/\nHTTP_CODE:\d+\s*$/, "").trim();
    if (bodyOut.includes("Protected by Vercel Authentication")) {
      return { status: 0, body: bodyOut, protectionBlocked: true };
    }
    return { status, body: bodyOut };
  } catch (e) {
    const stdout = String(e.stdout || "");
    const stderr = String(e.stderr || "");
    const combined = stdout || stderr;
    if (combined.includes("Protected by Vercel Authentication")) {
      return { status: 0, body: combined, protectionBlocked: true };
    }
    const m = combined.match(/HTTP_CODE:(\d+)/);
    return { status: m ? Number(m[1]) : e.status ?? 1, body: redactBody(combined) };
  }
}

async function fetchHttp(path, { method = "GET", bearer, body } = {}) {
  const url = `${ORIGIN}${path}`;
  const headers = { Accept: "application/json" };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (process.env.VERCEL_PROTECTION_BYPASS) headers["x-vercel-protection-bypass"] = process.env.VERCEL_PROTECTION_BYPASS;
  else if (process.env.VERCEL_OIDC_TOKEN) headers["x-vercel-trusted-oidc-idp-token"] = process.env.VERCEL_OIDC_TOKEN;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: "manual", signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  return { status: res.status, body: text, contentType: res.headers.get("content-type") || "" };
}

async function httpRequest(path, opts) {
  if (process.env.VERCEL_PROTECTION_BYPASS || process.env.VERCEL_OIDC_TOKEN) return fetchHttp(path, opts);
  return vercelCurl(path, opts);
}

async function setAdministrativePause(client, paused, nowMs) {
  const placeholders = "$1, $2";
  await client.query(`select public.rfp_set_administrative_pause(${placeholders})`, [paused, nowMs]);
  const state = await client.query("select administrative_pause from rfp_authority.writer_state where id = 1");
  if (state.rows[0]?.administrative_pause !== paused) fail("administrative pause transition not confirmed");
}

async function main() {
  const evidence = {
    runTag: RUN_TAG,
    origin: ORIGIN,
    candidateChecks: {},
    act02c: {},
    act02d: {},
    act02e: {},
    regression: {},
  };

  if (ORIGIN !== EXPECTED_ORIGIN) fail("preview origin must match the isolated branch alias");
  const db = new URL(DB_URL);
  if (db.protocol !== "postgresql:" || db.pathname !== "/postgres" || db.port !== "5432" || !((db.username === "postgres.pcccjzfiidkulktblqmr" && db.hostname.endsWith(".pooler.supabase.com")) || (db.username === "postgres" && db.hostname === "db.pcccjzfiidkulktblqmr.supabase.co"))) fail("database must be the isolated acceptance project");
  if (!INTAKE || !COORD || INTAKE === COORD) fail("distinct intake and coordinator bearer credentials required before connecting");

  const pool = new pg.Pool({ connectionString: DB_URL, max: 2 });
  const client = await pool.connect();

  try {
    evidence.act02e.baselineFingerprints = await authorityFingerprints(client);

    // ACT-02E privilege spot-check (read-only)
    const priv = await client.query(`
      select count(*)::int as total,
        count(*) filter (where has_function_privilege('service_role', p.oid, 'EXECUTE'))::int as service_role_exec,
        count(*) filter (where has_function_privilege('anon', p.oid, 'EXECUTE'))::int as anon_exec,
        count(*) filter (where has_function_privilege('authenticated', p.oid, 'EXECUTE'))::int as auth_exec
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'rfp_%'
    `);
    evidence.act02e.rfpFunctionPrivileges = priv.rows[0];
    const rls = await client.query(`
      select c.relname, c.relrowsecurity as rls_enabled
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'rfp_authority'
      order by c.relname
    `);
    evidence.act02e.authorityRls = rls.rows;

    // ACT-02C HTTP
    if (!INTAKE || !COORD) fail("RFP_DISCOVERY_INTAKE_SECRET and RFP_COORDINATOR_SECRET required for hosted HTTP");

    const negDiag = await httpRequest("/api/discovery/runtime-auth-diagnostic", {});
    const negPref = await httpRequest("/api/discovery/staging/preflight", {});
    evidence.act02c.negative = {
      runtimeAuth: { status: negDiag.status, snippet: redactBody(String(negDiag.body)).slice(0, 200) },
      preflight: { status: negPref.status, snippet: redactBody(String(negPref.body)).slice(0, 200) },
    };

    const posDiag = await httpRequest("/api/discovery/runtime-auth-diagnostic", { bearer: INTAKE });
    const posPref = await httpRequest("/api/discovery/staging/preflight", { bearer: COORD });
    evidence.act02c.positive = {
      runtimeAuth: { status: posDiag.status, snippet: redactBody(String(posDiag.body)).slice(0, 400) },
      preflight: { status: posPref.status, snippet: redactBody(String(posPref.body)).slice(0, 400) },
    };

    function assertJson(res, status, label) {
      if (res.status !== status) fail(`${label}: HTTP ${res.status}, expected ${status}`);
      try { return JSON.parse(res.body); } catch { fail(`${label}: expected application JSON`); }
    }
    for (const [label, res] of [["negative runtime", negDiag], ["negative preflight", negPref]]) {
      if (assertJson(res, 401, label).error !== "Unauthorized") fail(`${label}: expected application Unauthorized`);
    }
    const diag = assertJson(posDiag, 200, "positive runtime");
    const safety = diag.safety || {};
    if (diag.ok !== true || diag.authorizedWith !== "intake" || safety.configuredAuthorityMode !== "supabase" || safety.canonicalWritebackEnabled !== false || safety.digestDeliveryEnabled !== false || safety.administrativePause !== true || safety.supabaseRpcProbe !== "success" || safety.googleMachineTokenExchange !== "success" || safety.registryReadConnectivity !== "success") fail("positive runtime diagnostic did not prove safe machine connectivity");
    const preflight = assertJson(posPref, 200, "positive preflight");
    if (preflight.ok !== true || preflight.readOnly !== true || preflight.isolatedFromCanonical !== true || preflight.headerValid !== true || preflight.stagingWorkbookId !== EXPECTED_STAGE_ID || preflight.pendingRowCount !== 1) fail("staging preflight did not prove one isolated pending fixture");
    if (priv.rows[0]?.total !== 20 || priv.rows[0]?.service_role_exec !== 20 || priv.rows[0]?.anon_exec !== 0 || priv.rows[0]?.auth_exec !== 0 || rls.rows.filter(r => r.rls_enabled).length !== 4) fail("ACT-02E privilege/RLS assertions failed");
    function assertDrain(res, label, expected) {
      const data = assertJson(res, 200, label);
      if (!data.ok || data.mode !== "simulate" || data.processed !== 1 || !data.notes?.includes(`${FIXTURE}:${expected}`) || data.rejected !== 0 || data.quarantined !== 0 || data.duplicate !== 0 || data.queued !== (expected === "WOULD_QUEUE" ? 1 : 0) || data.blocked !== (expected === "BLOCKED" ? 1 : 0)) fail(`${label}: incorrect fixture classification or counters`);
    }

    const intakeDrain = await httpRequest("/api/discovery/staging/drain", { method: "POST", bearer: INTAKE, body: { mode: "simulate" } });
    if (assertJson(intakeDrain, 401, "intake-only drain rejection").error !== "Unauthorized") fail("intake bearer must not grant coordinator drain");
    evidence.act02c.intakeOnlyDrainRejected = true;
    const beforeDrain = await authorityFingerprints(client);

    // ACT-02D phase 1 — under administrative pause (must be true)
    const pauseRow = await client.query(`select administrative_pause, mode, owner, inflight_request_id, uncertain_request_id from rfp_authority.writer_state where id = 1`);
    const writer = pauseRow.rows[0];
    if (!writer?.administrative_pause || writer.mode !== "paused" || writer.owner || writer.inflight_request_id || writer.uncertain_request_id) fail("acceptance writer must be paused, idle and certain before simulation");

    for (let i = 0; i < 2; i++) {
      const drain = await httpRequest("/api/discovery/staging/drain", {
        method: "POST",
        bearer: COORD,
        body: { mode: "simulate" },
      });
      assertDrain(drain, `paused simulate ${i + 1}`, "BLOCKED");
      evidence.act02d[`simulatePausedDrain${i + 1}`] = {
        status: drain.status,
        snippet: redactBody(String(drain.body)).slice(0, 500),
      };
    }

    const afterPausedDrain = await authorityFingerprints(client);
    evidence.act02d.afterPausedDrainFingerprints = afterPausedDrain;
    for (const t of AUTH_TABLES) {
      if (beforeDrain[t].md5 !== afterPausedDrain[t].md5 || beforeDrain[t].count !== afterPausedDrain[t].count) {
        fail(`authority mutation during paused simulate on ${t}`);
      }
    }

    // ACT-02D phase 2 — operational classification window
    const now = Date.now();
    try {
      await setAdministrativePause(client, false, now);
      const beforeOperational = await authorityFingerprints(client);
      evidence.act02d.beforeOperationalDrainFingerprints = beforeOperational;
      for (let i = 0; i < 2; i++) {
        const drain = await httpRequest("/api/discovery/staging/drain", {
          method: "POST",
          bearer: COORD,
          body: { mode: "simulate" },
        });
        evidence.act02d[`simulateOperationalDrain${i + 1}`] = {
          status: drain.status,
          snippet: redactBody(String(drain.body)).slice(0, 500),
        };
        assertDrain(drain, `operational simulate ${i + 1}`, "WOULD_QUEUE");
      }
      const afterOp = await authorityFingerprints(client);
      evidence.act02d.afterOperationalDrainFingerprints = afterOp;
      for (const t of AUTH_TABLES) {
        if (beforeOperational[t].md5 !== afterOp[t].md5 || beforeOperational[t].count !== afterOp[t].count) {
          fail(`authority mutation during operational simulate on ${t}`);
        }
      }
    } finally {
      await setAdministrativePause(client, true, Date.now());
      const restored = await client.query(`select administrative_pause from rfp_authority.writer_state where id = 1`);
      evidence.act02d.pauseRestored = Boolean(restored.rows[0]?.administrative_pause);
    }

    evidence.act02e.finalFingerprints = await authorityFingerprints(client);
    if (!evidence.act02d.pauseRestored) fail("administrative pause restoration not verified");
    // Separate independent before/after workbook readback is required for full ACT-02D PASS.
    evidence.status = "HTTP_DB_PASS_PENDING_INDEPENDENT_SHEETS_READBACK";
    const outPath = process.argv[2] || "docs/rfp-activation/act-02c-02e-evidence.json";
    writeFileSync(outPath, JSON.stringify(evidence, null, 2));
    console.log(`__ACT02C02E_JSON__${JSON.stringify({ runTag: RUN_TAG, status: evidence.status, outPath })}__END__`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(redactBody(String(e?.message || e)));
  process.exit(1);
});