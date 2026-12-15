// ACT-03B/C: isolated hosted intake/replay, receipt boundary, simulated delivery.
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

const RUN_TAG = `ACT-03-${new Date().toISOString().replace(/[:.]/g, "-")}`;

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
  const evidence={runTag:RUN_TAG,origin:ORIGIN,intake:{},digest:{},receipt:{},initial:{},final:{}};
  const discoveryRunId="RFP-RUN-"+RUN_TAG;
  const requestId="req-"+RUN_TAG;
  const payload={schemaVersion:1,discoveryRunId,requestId,submittedAt:new Date().toISOString(),kind:"zero_run",bundle:{row:[discoveryRunId,new Date().toISOString().slice(0,10),"ACT-03 isolated synthetic",0,"Acceptance-only zero-run"]}};
  const intakeId=discoveryRunId+":"+requestId;
  const post=(path,bearer,body)=>httpRequest(path,{method:"POST",bearer,body});
  try {
    const {rows:[state]}=await c.query("select * from rfp_authority.writer_state where id=1");
    assert(state?.administrative_pause===true&&state.mode==="paused"&&!state.owner&&!state.inflight_request_id&&!state.uncertain_request_id,"Writer must be paused and idle");
    const diag=json(await httpRequest("/api/discovery/runtime-auth-diagnostic",{bearer:INTAKE}),200,"runtime diagnostic");
    assert(diag.ok&&diag.authorizedWith==="intake"&&diag.safety?.administrativePause===true&&diag.safety?.canonicalWritebackEnabled===false&&diag.safety?.digestDeliveryEnabled===false&&diag.safety?.supabaseRpcProbe==="success"&&diag.safety?.registryReadConnectivity==="success","Unsafe runtime or absent machine access");
    const pref=json(await httpRequest("/api/discovery/staging/preflight",{bearer:INTAKE}),200,"staging preflight");
    assert(pref.ok&&pref.isolatedFromCanonical&&pref.stagingWorkbookId===EXPECTED_STAGE_ID,"Staging identity mismatch");
    const before=await authorityFingerprints(c);
    evidence.initial=before;
    const negative=json(await post("/api/discovery/intake",undefined,payload),401,"unauthenticated intake");
    assert(negative.error==="Unauthorized","Expected application denial");
    json(await post("/api/coordinator/run",INTAKE,{}),401,"intake-only coordinator denial");
    // Prove paused intake cannot create a claim.
    const paused=await post("/api/discovery/intake",INTAKE,payload);
    assert([409,503].includes(paused.status),"Paused intake did not fail closed");
    const afterDenied=await authorityFingerprints(c);
    assert(JSON.stringify(before)===JSON.stringify(afterDenied),"Unauthorized/paused paths mutated authority");
    try {
      await setAdministrativePause(c,false,Date.now());
      const queued=json(await post("/api/discovery/intake",INTAKE,payload),200,"first intake");
      assert(queued.ok&&queued.status==="QUEUED"&&queued.intakeId===intakeId,"First intake not queued");
      const dup=json(await post("/api/discovery/intake",INTAKE,payload),200,"duplicate");
      assert(dup.ok&&dup.status==="DUPLICATE"&&dup.intakeId===intakeId,"Replay did not dedup");
      const changed=structuredClone(payload);changed.bundle.row[4]="different synthetic payload";
      const conflict=json(await post("/api/discovery/intake",INTAKE,changed),409,"conflicting replay");
      assert(conflict.error==="Intake identity conflict","Conflict did not fail with identity rejection");
      const {rows:[claim]}=await c.query("select status,fence,queue_status,payload_digest from rfp_authority.discovery_intake_claim where intake_id=$1",[intakeId]);
      const expectedDigest=JSON.stringify([discoveryRunId,requestId,payload.kind,payload.bundle]);
      assert(claim?.status==="COMPLETED"&&claim.queue_status==="PENDING"&&claim.payload_digest===expectedDigest,"Authority claim not completed exactly");
      evidence.intake={intakeId,discoveryRunId,requestId,first:queued.status,duplicate:dup.status,conflict:conflict.error,claimStatus:claim.status,fence:claim.fence,expectedDigest};
      // Actual coordinator mutation remains deliberately disabled in ACT-03 acceptance mode.
      const receipt=json(await httpRequest(queued.receiptLookup,{bearer:INTAKE}),404,"unprocessed receipt");
      assert(receipt.error==="Receipt not found","Unexpected receipt before coordinator");
      evidence.receipt={authorizedMissingReceipt:true,terminalReceipt:"NOT RUN — production writeback disabled"};
      // This gate is intentionally simulated, never live Gmail. Only attempt if operator separately
      // verified branch-specific authorization and live=false; otherwise record the denial.
      const body={certificationRunId:RUN_TAG,idempotencyKey:"digest-"+RUN_TAG,simulationOnly:true};
      const attempt=process.env.RFP_ACT03_SIMULATED_GMAIL_CONFIRMED==="true" ? await post("/api/digest/deliver-test/gmail",COORD,body) : {status:403};
      if(attempt.status===403){
        evidence.digest={status:"BLOCKED — simulated Gmail certification authorization disabled"};
      } else {
        const first=json(attempt,200,"synthetic delivery");
        assert(first.synthetic&&first.transport==="simulated"&&first.ok&&first.attempted===1&&first.sent===1&&first.syntheticGmail?.replayed!==true&&first.syntheticGmail?.providerMessageId==="sim-"+body.idempotencyKey,"Expected simulated delivery only: "+JSON.stringify({transport:first.transport,ok:first.ok,attempted:first.attempted,sent:first.sent,ledgerUncertain:first.ledgerUncertain,blocked:first.blocked,notes:first.notes}));
        const second=json(await post("/api/digest/deliver-test/gmail",COORD,body),200,"synthetic replay");
        assert(second.transport==="simulated"&&second.attempted===0&&second.sent===1&&second.syntheticGmail?.replayed===true&&second.syntheticGmail?.providerMessageId==="sim-"+body.idempotencyKey,"Duplicate send not suppressed: "+JSON.stringify({transport:second.transport,attempted:second.attempted,sent:second.sent,notes:second.notes}));
        const {rows:[delivery]}=await c.query("select count(*)::int as attempts,count(*) filter(where status='SENT')::int as sent from rfp_authority.digest_delivery_attempt where digest_run_id=$1 and attempt_id=$2",["SYNTH-GMAIL:"+RUN_TAG,body.idempotencyKey]);
        assert(delivery.attempts===1&&delivery.sent===1,"Synthetic ledger mismatch");
        evidence.digest={status:"SIMULATED_PASS",attemptId:body.idempotencyKey,firstAttempted:first.attempted,replayAttempted:second.attempted,ledger:delivery};
      }
    }finally{await setAdministrativePause(c,true,Date.now());}
    evidence.final=await authorityFingerprints(c);
    evidence.status="INTAKE_HTTP_DB_PASS_PENDING_INDEPENDENT_SHEETS_READBACK";
    const outPath="docs/rfp-activation/act-03-hosted-evidence.json";writeFileSync(outPath,JSON.stringify(evidence,null,2));
    console.log("__ACT03_JSON__"+JSON.stringify({runTag:RUN_TAG,status:evidence.status,digest:evidence.digest.status,outPath})+"__END__");
  }finally{c.release();await pool.end();}
}
main().catch(e=>{console.error(redactBody(String(e?.message||e)));process.exitCode=1;});
