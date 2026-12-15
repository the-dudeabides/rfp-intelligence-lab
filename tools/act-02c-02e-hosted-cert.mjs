/**
 * ACT-02C–02E hosted acceptance runner (acceptance Supabase + Vercel preview alias).
 * Reads secrets from environment only — never logs bearer tokens or connection strings.
 *
 * Required env:
 *   RFP_APPLICATION_ORIGIN — branch preview alias (https://…vercel.app)
 *   RFP_DISCOVERY_INTAKE_SECRET, RFP_COORDINATOR_SECRET
 *   RFP_WRITER_AUTHORITY_DATABASE_URL — acceptance pooler
 *   RFP_REGISTRY_REFRESH_TOKEN — machine Sheets access (optional for sheet readback)
 *
 * Optional:
 *   VERCEL_OIDC_TOKEN or authorized `vercel curl` (bypasses deployment protection)
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import pg from "pg";

const ORIGIN = (process.env.RFP_APPLICATION_ORIGIN || "").replace(/\/$/, "");
const INTAKE = process.env.RFP_DISCOVERY_INTAKE_SECRET || "";
const COORD = process.env.RFP_COORDINATOR_SECRET || "";
const DB_URL = process.env.RFP_WRITER_AUTHORITY_DATABASE_URL || "";
const RUN_TAG = `ACT-02C02E-${new Date().toISOString().replace(/[:.]/g, "-")}`;

const AUTH_TABLES = [
  "rfp_authority.writer_state",
  "rfp_authority.discovery_intake_claim",
  "rfp_authority.mutation_audit",
  "rfp_authority.digest_delivery_attempt",
];

function fail(msg) {
  console.error(`[${RUN_TAG}] FAIL: ${msg}`);
  process.exit(1);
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
  const curlCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  const curlArgs = ["vercel", "curl", path, "--deployment", deployment, "--yes"];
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
    const raw = execFileSync(curlCmd, curlArgs, { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"] });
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
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, body: text, contentType: res.headers.get("content-type") || "" };
}

async function httpRequest(path, opts) {
  const viaVercel = vercelCurl(path, opts);
  if (!viaVercel.protectionBlocked) return viaVercel;
  return fetchHttp(path, opts);
}

async function setAdministrativePause(client, paused, nowMs) {
  const placeholders = "$1, $2";
  await client.query(`select public.rfp_set_administrative_pause(${placeholders})`, [paused, nowMs]);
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

  if (!DB_URL.includes("pcccjzfiidkulktblqmr")) fail("RFP_WRITER_AUTHORITY_DATABASE_URL must target acceptance project ref");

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

    if (negDiag.status !== 401 && !String(negDiag.body).includes("Unauthorized")) {
      fail(`negative runtime-auth expected 401, got ${negDiag.status}`);
    }

    const beforeDrain = await authorityFingerprints(client);

    // ACT-02D phase 1 — under administrative pause (must be true)
    const pauseRow = await client.query(`select administrative_pause from rfp_authority.writer_state where id = 1`);
    if (!pauseRow.rows[0]?.administrative_pause) fail("administrative_pause must be true before simulate-under-pause");

    for (let i = 0; i < 2; i++) {
      const drain = await httpRequest("/api/discovery/staging/drain", {
        method: "POST",
        bearer: COORD,
        body: { mode: "simulate" },
      });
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
    await setAdministrativePause(client, false, now);
    try {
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
        if (!String(drain.body).includes("WOULD_QUEUE") && !String(drain.body).includes("WOULD_DUPLICATE")) {
          fail(`operational simulate drain ${i + 1} missing WOULD_QUEUE classification`);
        }
      }
      const afterOp = await authorityFingerprints(client);
      evidence.act02d.afterOperationalDrainFingerprints = afterOp;
      for (const t of AUTH_TABLES) {
        if (beforeDrain[t].md5 !== afterOp[t].md5 || beforeDrain[t].count !== afterOp[t].count) {
          fail(`authority mutation during operational simulate on ${t}`);
        }
      }
    } finally {
      await setAdministrativePause(client, true, Date.now() + 5000);
      const restored = await client.query(`select administrative_pause from rfp_authority.writer_state where id = 1`);
      evidence.act02d.pauseRestored = Boolean(restored.rows[0]?.administrative_pause);
    }

    evidence.act02e.finalFingerprints = await authorityFingerprints(client);
    evidence.status = "PASS";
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