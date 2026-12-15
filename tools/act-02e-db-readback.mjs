import { createHash } from "node:crypto";
import pg from "pg";

const u = process.env.RFP_WRITER_AUTHORITY_DATABASE_URL;
if (!u || !u.includes("pcccjzfiidkulktblqmr")) {
  console.error("RFP_WRITER_AUTHORITY_DATABASE_URL must target acceptance ref pcccjzfiidkulktblqmr");
  process.exit(1);
}

const tables = ["writer_state", "discovery_intake_claim", "mutation_audit", "digest_delivery_attempt"];
const client = new pg.Client({ connectionString: u });
await client.connect();
for (const name of tables) {
  const rel = `rfp_authority.${name}`;
  const count = (await client.query(`select count(*)::text as c from ${rel}`)).rows[0].c;
  const rows = (await client.query(`select to_jsonb(x) as row from ${rel} x order by 1`)).rows.map((r) => r.row);
  const md5 = createHash("md5").update(JSON.stringify(rows)).digest("hex");
  console.log(`${name}: ${count}/${md5}`);
}
const priv = await client.query(`
  select count(*)::int as total,
    count(*) filter (where has_function_privilege('service_role', p.oid, 'EXECUTE'))::int as sr,
    count(*) filter (where has_function_privilege('anon', p.oid, 'EXECUTE'))::int as an,
    count(*) filter (where has_function_privilege('authenticated', p.oid, 'EXECUTE'))::int as au
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'rfp_%'
`);
console.log("rfp_function_privileges", priv.rows[0]);
const pause = (
  await client.query(`select administrative_pause from rfp_authority.writer_state where id = 1`)
).rows[0];
console.log("administrative_pause", pause.administrative_pause);
await client.end();