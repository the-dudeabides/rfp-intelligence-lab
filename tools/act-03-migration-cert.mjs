// ACT-03A: fresh local disposable PostgreSQL migration-chain certification.
// Never use RFP_WRITER_AUTHORITY_DATABASE_URL here.
import pg from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const raw = process.env.RFP_DISPOSABLE_TEST_DATABASE_URL;
if (process.env.RFP_ALLOW_DESTRUCTIVE_POSTGRES_TESTS !== "true" || !raw) throw new Error("Explicit disposable database authorization required");
const url = new URL(raw);
if (!["postgresql:", "postgres:"].includes(url.protocol) || !["localhost","127.0.0.1","[::1]"].includes(url.hostname) || url.pathname !== "/rfp_act03_disposable") throw new Error("Only the dedicated localhost rfp_act03_disposable database is allowed");
const c = new pg.Client({connectionString:raw});
await c.connect();
const assert = (condition, msg) => { if (!condition) throw new Error(msg); };
try {
  const {rows:[initial]} = await c.query("select current_database() as db, current_setting('server_version_num')::int as version, to_regnamespace('rfp_authority') is null as fresh");
  assert(initial.db === "rfp_act03_disposable" && initial.fresh && initial.version >= 170000 && initial.version < 180000, "Fresh PostgreSQL 17 required");
  // Supabase-compatible roles in the disposable instance; no cloud credentials.
  await c.query("create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;");
  const files = readdirSync("supabase/migrations").filter(f=>f.endsWith(".sql")).sort();
  assert(files.length >= 9, "Unexpected incomplete migration inventory");
  const migrations=[];
  for (const file of files) {
    const sql = readFileSync("supabase/migrations/"+file,"utf8");
    console.log("Applying "+file);
    await c.query(sql);
    migrations.push({file,sha256:createHash("sha256").update(sql).digest("hex")});
  }
  const {rows:[rpc]}=await c.query("select count(*)::int as total,count(*) filter(where has_function_privilege('service_role',p.oid,'EXECUTE'))::int as service_exec,count(*) filter(where has_function_privilege('anon',p.oid,'EXECUTE'))::int as anon_exec,count(*) filter(where has_function_privilege('authenticated',p.oid,'EXECUTE'))::int as auth_exec from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and left(p.proname,4)='rfp_'");
  assert(rpc.total===20&&rpc.service_exec===20&&rpc.anon_exec===0&&rpc.auth_exec===0,"RPC privilege parity failed");
  const {rows:[rls]}=await c.query("select count(*)::int as total,count(*) filter(where relrowsecurity)::int as enabled from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='rfp_authority' and c.relkind='r'");
  assert(rls.total===4&&rls.enabled===4,"RLS parity failed");
  const {rows:[probe]}=await c.query("select public.rfp_writer_authority_probe() as result");
  assert(probe.result?.ok===true,"authority probe failed");
  const peer=new pg.Client({connectionString:raw});
  await peer.connect();
  try {
    await c.query("select public.rfp_set_administrative_pause(false,$1)",[Date.now()]);
    const acquire=async(db,n)=>(await db.query("select public.rfp_acquire_writer_session($1,$2,'intelligence',60000,$3) as r",["worker-"+n,"window-"+n,Date.now()])).rows[0].r;
    const pair=await Promise.all([acquire(c,0),acquire(peer,1)]);
    assert(pair.filter(x=>x.acquired===true).length===1 && pair.filter(x=>x.acquired===false).length===1,"two-connection exclusion");
    const n=pair.findIndex(x=>x.acquired),fence=pair[n].fence;
    const release=async(f)=>(await peer.query("select public.rfp_release_writer_session($1,$2,$3) as r",["worker-"+n,f,Date.now()])).rows[0].r;
    assert(!(await release(fence+1)).released && (await release(fence)).released,"release fencing");
    console.log("ACT05 independent worker and stale fence PASS");
  } finally {await peer.end();}
  console.log("__ACT03A_JSON__"+JSON.stringify({status:"PASS",version:initial.version,migrations,rpc,rls,probe:probe.result})+"__END__");
} finally {await c.end();}
