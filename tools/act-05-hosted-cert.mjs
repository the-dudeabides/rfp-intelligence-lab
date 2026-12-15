// ACT-05: operator-controlled supervised insert and amendment.
// Reuses the already-certified Vercel CLI transport; never enables production writeback.
import { createHash, createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import pg from "pg";

const ORIGIN = (process.env.RFP_APPLICATION_ORIGIN || "").replace(/\/$/, "");
const INTAKE = process.env.RFP_DISCOVERY_INTAKE_SECRET || "";
const COORD = process.env.RFP_COORDINATOR_SECRET || "";
const DB_URL = process.env.RFP_WRITER_AUTHORITY_DATABASE_URL || "";
const EXPECTED_ORIGIN = "https://rfp-intelligence-lab-git-feat-rfp-activa-66c3e4-joshhirsch-7930.vercel.app";
const SHEET="1EOi1bImMpaww8UxKEm5sAu-LlRiYsLTk2ctAAmCqjkQ";

const RUN_TAG = `ACT-05-${new Date().toISOString().replace(/[:.]/g, "-")}`;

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
  if(body!==undefined) curlArgs.push("--header","X-RFP-Certification: ACT05");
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
  if(body!==undefined) headers["X-RFP-Certification"]="ACT05";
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
  assert(db.protocol==="postgresql:" && [...db.searchParams.keys()].every(k=>["sslmode","ssl","application_name"].includes(k)) && db.pathname==="/postgres" && db.port==="5432" && ((db.username==="postgres.pcccjzfiidkulktblqmr"&&db.hostname.endsWith(".pooler.supabase.com"))||(db.username==="postgres"&&db.hostname==="db.pcccjzfiidkulktblqmr.supabase.co")),"Only acceptance database authorized");
  assert(INTAKE&&COORD&&INTAKE!==COORD,"Distinct preview credentials required");
  const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  assert(sha===process.argv[2] && /^[a-f0-9]{40}$/.test(sha),"Candidate mismatch");
  const c=new pg.Client({connectionString:DB_URL,connectionTimeoutMillis:12000});
  await c.connect();
  const state=async()=> (await c.query("select * from rfp_authority.writer_state where id=1")).rows[0];
  const idle=s=>s?.administrative_pause===true && s.mode==="paused" && !s.owner && !s.window_id && !s.inflight_request_id && !s.uncertain_request_id;
  const audit=async id=>(await c.query("select id,outcome,owner,fence from rfp_authority.mutation_audit where request_id=$1 order by id",[id])).rows;
  const claims=async id=>(await c.query("select intake_id,status,payload_digest from rfp_authority.discovery_intake_claim where request_id=$1",[id])).rows;
  const request=kind=>"req-act05-"+kind+"-001";
  const evidence={sha,run:RUN_TAG,restore:false,steps:[]};
  let phase="paused preflight";
  const post=async(kind,step,expected=200)=>{
    phase=kind+"/"+step;
    const expires=Date.now()+90000;
    const authorization="v1."+createHmac("sha256",INTAKE).update(JSON.stringify(["rfp-act05",SHEET,"operator",[sha,kind,step,expires]])).digest("hex");
    const res=await httpRequest("/api/coordinator/acceptance-certify",{method:"POST",bearer:COORD,body:{kind,step,sha,expires,authorization}});
    const x=json(res,expected,phase);
    assert(x.sha===sha && x.blocked===(expected!==200),"unexpected response");
    evidence.steps.push({kind,step,expected,fence:x.leaseFence,committed:x.committed,noop:x.noop});
    return x;
  };
  const receipt=async(id,status)=>{
    const r=json(await httpRequest("/api/mutation/receipt?principal=coordinator&requestId="+id,{bearer:INTAKE}),status,"receipt");
    if(status===200)assert(r.requestId===id && r.status==="COMMITTED","receipt identity");
  };
  try{
    assert((await c.query("select pg_try_advisory_lock(5121505) as ok")).rows[0].ok,"another runner");
    const start=await state();
    assert(idle(start) && Number(start.fence)===7,"expected paused ACT04 baseline");
    const before=await authorityFingerprints(c);
    assert(AUTH_TABLES.every((t,i)=>Number(before[t].count)===[1,6,27,2][i]),"authority drift");
    for(const kind of ["insert","revision"]){
      const id=request(kind);
      assert(!(await claims(id)).length && !(await audit(id)).length,"prior identity");
      await receipt(id,404);
    }
    await post("insert","baseline");
    const paused=await post("insert","prepare",409);
    assert(paused.notes.includes("ACT05 paused or unavailable") && JSON.stringify(before)===JSON.stringify(await authorityFingerprints(c)),"pause denial");
    try{
      await setAdministrativePause(c,false,Date.now());
      phase="exclusive worker";
      const owner="supervisor-"+RUN_TAG;
      const lock=(await c.query("select public.rfp_acquire_writer_session($1,$2,'intelligence',90000,$3) r",[owner,RUN_TAG,Date.now()])).rows[0].r;
      assert(lock.acquired,"unable to establish supervised lease");
      try{
        const excluded=await post("insert","prepare",409);
        assert(excluded.notes.includes("ACT05 worker excluded") && !(await claims(request("insert"))).length,"competing worker not excluded");
      }finally{
        const released=(await c.query("select public.rfp_release_writer_session($1,$2,$3) r",[owner,lock.fence,Date.now()])).rows[0].r;
        assert(released.released,"supervisor release failed");
      }
      for(const kind of ["insert","revision"]){
        const id=request(kind);
        if(kind==="revision")await post(kind,"baseline");
        const prep=await post(kind,"prepare");
        const rows=await claims(id);
        assert(prep.processed===1 && rows.length===1 && rows[0].status==="COMPLETED" && rows[0].intake_id==="RFP-RUN-ACT05-"+kind+"-001:"+id && !(await audit(id)).length,"prepare proof");
        const [run,req,k,bundle]=JSON.parse(rows[0].payload_digest);
        assert(run+":"+req===rows[0].intake_id && k===kind && bundle.opportunity[0]==="RFP-ACT05-FICTION-001" && bundle.opportunity[10]===(kind==="insert"?1:2),"digest binding");
        const conflict=(await c.query("select public.rfp_discovery_intake_claim($1,$2,$3,$4,$5) r",[run,id,rows[0].payload_digest+"-conflict","cert-check",Date.now()])).rows[0].r;
        assert(conflict.conflict===true,"conflict not rejected");
        await receipt(id,404);
        const committed=await post(kind,"commit");
        assert(committed.committed===1 && committed.noop===0,"first mutation");
        await receipt(id,404);
        for(const step of ["repair","replay"]){
          const repaired=await post(kind,step);
          assert(repaired.noop===1 && repaired.committed===0,"recovery not proven");
          await receipt(id,200);
        }
        const events=await audit(id);
        assert(events.length===2 && events[0].outcome==="mutation_begin" && events[1].outcome==="committed" && events.every(x=>Number(x.fence)===committed.leaseFence && x.owner===events[0].owner) && JSON.stringify(rows)===JSON.stringify(await claims(id)),"audit or claim drift");
        evidence[kind]=events;
      }
    } finally {
      await setAdministrativePause(c,true,Date.now());
      evidence.restore=idle(await state());
      assert(evidence.restore,"pause or idle unconfirmed");
    }
    const after=await authorityFingerprints(c);
    assert(before[AUTH_TABLES[3]].md5===after[AUTH_TABLES[3]].md5,"delivery ledger changed");
    evidence.before=before;evidence.after=after;
    evidence.status="PENDING_INDEPENDENT_READBACK";
    console.log("__ACT05_JSON__"+JSON.stringify(evidence)+"__END__");
  }catch(e){
    console.error(JSON.stringify({phase,restore:evidence.restore,reason:String(e.message).startsWith("["+RUN_TAG+"]")?e.message:"transport or database failure"}));
    throw e;
  }finally{await c.end();}
}
main().catch(()=>{ console.error("ACT05 stopped. Inspect state before any retry."); process.exitCode=1; });
