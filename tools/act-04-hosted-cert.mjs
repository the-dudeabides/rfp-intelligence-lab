// ACT-04: fixed-fixture isolated coordinator and interrupted projection replay.
// Reuses the already-certified Vercel CLI transport; never enables production writeback.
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

const RUN_TAG = `ACT-04-${new Date().toISOString().replace(/[:.]/g, "-")}`;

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


function json(res, status, label) {
  if (res.status !== status) fail(label+": HTTP "+res.status+" expected "+status);
  try { return JSON.parse(res.body); } catch { fail(label+": application JSON required"); }
}
const assert = (ok,msg)=>{if(!ok)fail(msg);};
async function main() {
  assert(ORIGIN===EXPECTED_ORIGIN,"Use exact acceptance preview alias");
  const db=new URL(DB_URL);
  assert(db.protocol==="postgresql:" && db.pathname==="/postgres" && db.port==="5432" && ((db.username==="postgres.pcccjzfiidkulktblqmr"&&db.hostname.endsWith(".pooler.supabase.com"))||(db.username==="postgres"&&db.hostname==="db.pcccjzfiidkulktblqmr.supabase.co")),"Only acceptance database authorized");
  assert(INTAKE&&COORD&&INTAKE!==COORD,"Distinct preview credentials required");
  const pool=new pg.Pool({connectionString:DB_URL,max:1});
  const c=await pool.connect();
  const requestId="req-act-03-sched-001", intakeId="RFP-RUN-ACT-03-SCHED-001:"+requestId;
  const route="/api/coordinator/acceptance-certify",receipt="/api/mutation/receipt?principal=coordinator&requestId="+requestId;
  const post=(checkpoint,bearer=COORD,stagingRowId="ACT-03-SCHED-001")=>httpRequest(route,{method:"POST",bearer,body:{stagingRowId,checkpoint}});
  const getReceipt=()=>httpRequest(receipt,{bearer:INTAKE});
  const audit=async()=> (await c.query("select outcome,fence,owner from rfp_authority.mutation_audit where request_id=$1 order by id",[requestId])).rows;
  const claim=async()=> (await c.query("select status,queue_status,payload_digest from rfp_authority.discovery_intake_claim where intake_id=$1",[intakeId])).rows;
  const evidence={runTag:RUN_TAG,requestId,scenarios:[],restore:false};
  try{
    const {rows:[state]}=await c.query("select * from rfp_authority.writer_state where id=1");
    assert(state?.administrative_pause===true&&state.mode==="paused"&&!state.owner&&!state.inflight_request_id&&!state.uncertain_request_id,"Writer must be paused and idle");
    assert((await claim()).length===0&&(await audit()).length===0,"Fixture previously attempted; reconcile before replay");
    const before=await authorityFingerprints(c);
    json(await post("complete",INTAKE),401,"intake-only coordinator denial");
    json(await post("complete",COORD,"WRONG-FIXTURE"),400,"wrong fixture denial");
    json(await post("complete"),409,"administrative pause denial");
    json(await getReceipt(),404,"initial receipt absent");
    assert(JSON.stringify(before)===JSON.stringify(await authorityFingerprints(c)),"Denied requests mutated authority");
    try {
      await setAdministrativePause(c,false,Date.now());
      const first=json(await post("after-intake"),200,"intake checkpoint");
      assert(first.ok&&first.intake==="queued"&&first.stagingAck==="PENDING","Expected first projection with ack interrupted");
      assert((await claim()).length===1&&(await claim())[0].status==="COMPLETED","Intake claim not completed");
      json(await getReceipt(),404,"receipt absent before mutation");
      evidence.scenarios.push(first);
      const second=json(await post("after-commit"),200,"canonical checkpoint");
      assert(second.ok&&second.intake==="duplicate"&&second.stagingAck==="ACKED"&&second.canonical==="committed","Expected fenced commit and ack");
      json(await getReceipt(),404,"receipt remains absent until projection");
      evidence.scenarios.push(second);
      const third=json(await post("complete"),200,"receipt recovery");
      assert(third.ok&&third.canonical==="committed_replay"&&third.receipt==="COMMITTED","Expected authoritative replay and terminal receipt");
      const terminal=json(await getReceipt(),200,"terminal receipt");
      assert(terminal.status==="COMMITTED"&&terminal.requestId===requestId,"Terminal receipt mismatch");
      evidence.scenarios.push(third);
      const fourth=json(await post("complete"),200,"completed replay");
      assert(fourth.ok&&fourth.canonical==="committed_replay"&&fourth.receipt==="COMMITTED","Expected no second mutation");
      evidence.scenarios.push(fourth);
      const events=await audit();
      assert(events.filter(x=>x.outcome==="mutation_begin").length===1&&events.filter(x=>x.outcome==="committed").length===1&&events.length===2,"Mutation audit not exactly one begin/commit");
      evidence.audit=events;
      assert((await claim()).length===1,"Intake row count changed");
    } finally {
      await setAdministrativePause(c,true,Date.now());
      const final=(await c.query("select * from rfp_authority.writer_state where id=1")).rows[0];
      evidence.restore=final.administrative_pause===true&&final.mode==="paused"&&!final.owner&&!final.inflight_request_id&&!final.uncertain_request_id;
      assert(evidence.restore,"Pause set but writer not idle; reconcile, do not retry");
    }
    const after=await authorityFingerprints(c);
    assert(JSON.stringify(before["rfp_authority.digest_delivery_attempt"])===JSON.stringify(after["rfp_authority.digest_delivery_attempt"]),"Digest ledger changed unexpectedly");
    evidence.status="HOSTED_CHECKPOINT_PASS_PENDING_INDEPENDENT_SHEETS_READBACK";
    const outPath="docs/rfp-activation/act-04-hosted-evidence.json";writeFileSync(outPath,JSON.stringify(evidence,null,2));
    console.log("__ACT04_JSON__"+JSON.stringify({runTag:RUN_TAG,status:evidence.status,requestId,restore:evidence.restore,outPath})+"__END__");
  }finally{c.release();await pool.end();}
}
main().catch(e=>{console.error(redactBody(String(e?.message||e)));process.exitCode=1;});
