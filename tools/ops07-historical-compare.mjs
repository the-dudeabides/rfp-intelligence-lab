// Read-only historical comparison. The caller must independently establish all
// DB claim, audit, HMAC/hosted and manual-event gates; this is not write authority.
import {readFileSync} from "node:fs";
import {registryIntegrity} from "../src/lib/registry-integrity.ts";
import {planInsert} from "../src/lib/ingestion-planner.ts";
const {registry,staging,intake,receipts,verifiedManualActivity=[]}=JSON.parse(readFileSync(0,"utf8"));
const fail=()=>{throw Error("Historical comparison failed")};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fields=[["opportunity","opportunities",11],["qualification","qualification",8],["evidence","evidence",4],["activity","activity",4],["run","runs",5]];
if(registryIntegrity(registry).length)fail();
const stages=staging.slice(1),ints=intake.slice(1),recs=receipts.slice(1);
if(stages.length!==ints.length||stages.length!==recs.length)fail();
const unique=(xs)=>new Set(xs).size===xs.length;
if(!unique(stages.map(s=>s[3]))||!unique(stages.map(s=>s[2]))||!unique(ints.map(s=>s[0]))||!unique(recs.map(s=>s[1])))fail();
let originals=0,plans=0;
for(const s of stages){
 const p=JSON.parse(s[7]),b=Object.fromEntries(fields.map(([k])=>[k,p.bundle[k]]));
 const d=JSON.stringify([p.discoveryRunId,p.requestId,p.kind,b]);
 if(p.schemaVersion!==1||p.kind!=="insert"||s[0]!==1||s[2]!==p.discoveryRunId||s[3]!==p.requestId||s[5]!==p.submittedAt||s[6]!=="insert"||s[11]!=="ACKED"||s[13]||s[4]!==d||s[7]!==JSON.stringify({schemaVersion:1,discoveryRunId:p.discoveryRunId,requestId:p.requestId,submittedAt:p.submittedAt,kind:"insert",bundle:b}))fail();
 const i=ints.filter(t=>t[2]===p.requestId),r=recs.filter(t=>t[1]===p.requestId);
 if(i.length!==1||r.length!==1||i[0][0]!==p.discoveryRunId+":"+p.requestId||i[0][1]!==p.discoveryRunId||i[0][3]!==p.submittedAt||i[0][4]!=="insert"||i[0][5]!==JSON.stringify({command:{kind:"insert",bundle:b},digest:d})||i[0][6]!=="COMMITTED"||r[0][2]!==d||r[0][3]!=="COMMITTED"||!/^v1\.[a-f0-9]{64}$/.test(r[0][4]))fail();
 for(const [k,t,w] of fields){if(!Array.isArray(b[k])||b[k].length!==w||registry[t].slice(1).filter(row=>eq(Array.from({length:w},(_,j)=>row[j]??""),b[k])).length!==1)fail();originals++}
 const extra=registry.activity.slice(1).filter(row=>row[0]===b.activity[0]&&!eq(row,b.activity));
 // Only explicitly separately audited exact rows can be projected. No implicit exclusions.
 if(extra.some(row=>!verifiedManualActivity.some(t=>eq(t,row))))continue;
 const projected={...registry,activity:registry.activity.filter(row=>!extra.some(t=>eq(t,row)))};
 const plan=planInsert(projected,b);if(plan.status!=="IDENTICAL_NOOP"||plan.appends.length!==0)fail();plans++;
}
console.log(JSON.stringify({stages:stages.length,exactOriginalRows:originals,identicalPlans:plans,manualAuditNeeded:stages.length-plans,cryptographicHmacVerified:false}));
