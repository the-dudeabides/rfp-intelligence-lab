// ACT-06D one-time operator. No HTTP listener, schedule, self-unpause or retry of mutations.
import {createHash} from "node:crypto";
import {recoveryGateway} from "../src/lib/recovery-gateway.server";
import {registryConfig} from "../src/lib/registry-config.server";
import {machineAccessToken,readDiscoveryStagingQueue} from "../src/lib/sheets-registry.server";
import {bookRead,validateBook,project,same,decodeIntake} from "../src/lib/coordinator-book.server";
import {parseDiscoveryIntake,intakePayloadDigest} from "../src/lib/discovery-intake";
import {check} from "./act-06d-preflight.mjs";

const stopAt=1797340434149;
const e=process.env;
const origin="https://rfp-intelligence-lab.vercel.app";
const db="https://knlbupzwcehswsuaffpj.supabase.co";
const result={pass:false,step:"binding"};
const verify=x=>{if(!x)throw Error("check failed")};
async function rpc(name,body={}){
 const key=e.RFP_SUPABASE_SERVICE_ROLE_KEY;
 const r=await fetch(db+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(5000)});
 verify(r.ok);const data=await r.json();verify(data.ok===true);return data;
}
const state=()=>rpc("rfp_writer_authority_readiness");
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function pause(){
 for(let i=0;i<3;i++){
   try{
     if((await state()).administrative_pause===true)return true;
     await rpc("rfp_set_administrative_pause",{p_paused:true,p_now_ms:Date.now()});
     if((await state()).administrative_pause===true)return true;
   }catch{}
 }
 return false;
}
async function main(){
 verify(Date.now()<stopAt && e.VERCEL_ENV==="production" && e.VERCEL_GIT_COMMIT_REF==="ops/act06d-supervised-001" &&
 e.RFP_SUPABASE_URL?.replace(/\/$/,"")===db && e.RFP_WRITER_AUTHORITY_MODE==="supabase" &&
 e.RFP_WRITER_AUTHORITY_ALLOW_MEMORY==="false" && e.RFP_WRITER_MODE==="paused" && e.RFP_ENABLE_WRITEBACK==="false" &&
 e.RFP_DIGEST_DELIVERY_ENABLED==="false" && e.RFP_DIGEST_TEST_SEND_AUTHORIZED==="false" &&
 e.RFP_DISCOVERY_STAGING_DRAIN_ENABLED!=="true" && e.RFP_ACCEPTANCE_MODE!=="true");
 const config=registryConfig(e);
 verify(config?.sheet==="1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM" && config.discoveryStagingSheet==="1m-oUdUJk_WdWO3G3YzewVD71dirY1VCPZ0nlKe8Gxbg" &&
 config.origin===origin && config.coordinatorSecret && config.coordinatorSecret!==config.intakeSecret);
 result.step="paused check";
 verify((await check(config.coordinatorSecret)).ok);
 const s=await state();
 verify(s.administrative_pause===true&&s.fence===0&&s.mode==="paused"&&!s.uncertain_request_id&&!s.inflight_request_id);
 result.step="row binding";
 const token=await machineAccessToken(config);
 verify(token);
 const queue=async()=>{
   const rows=await readDiscoveryStagingQueue(config,token);
   verify(rows.length===2&&createHash("sha256").update(JSON.stringify(rows[1])).digest("hex")==="bd4e2d09fa4918e758d3b2dc50ad3b856270112bfce8c482293a85a2144f3564");
   return rows[1];
 };
 const row=await queue();
 const parsed=parseDiscoveryIntake(JSON.parse(row[7]));
 verify(parsed.ok && intakePayloadDigest(parsed.payload)===row[4]&&parsed.command.kind==="insert"&&parsed.payload.requestId==="req-act06d-fswva-20261116-001");
 result.step="exact plan";
 const read=()=>bookRead(config.sheet,token);
 const before=await read();
 validateBook(before);
 for(const name of ["Discovery intake","Mutation receipts","Discovery run manifest","Digest ledger","Digest delivery queue","Digest delivery plan"])verify(before[name].length===1);
 const plan=project(before,parsed.command);
 verify(plan.plan.status==="INSERT"&&plan.data.length===5&&before.Opportunities.length===34&&before["Writer coordination"][1][0]==="paused"&&!before["Writer coordination"][1][1]);
 const calls={...e,RFP_WRITER_MODE:"intelligence",RFP_ENABLE_WRITEBACK:"true",RFP_DISCOVERY_STAGING_DRAIN_ENABLED:"true"};
 async function invoke(path,payload){
   const r=await recoveryGateway(new Request(origin+path,{method:"POST",headers:{Authorization:"Bearer "+config.coordinatorSecret,"Content-Type":"application/json"},body:JSON.stringify(payload)}),calls);
   verify(r?.ok);return r.json();
 }
 result.step="manual window";
 const until=Math.min(stopAt,Date.now()+120000);
 verify(until>Date.now()+30000);
 console.log("ACT06D_WAIT",until);
 while(Date.now()<until){
   const v=await state();
   if(v.administrative_pause===false){
     const timer=setTimeout(()=>void pause(),45000);
     try{
       verify(v.mode==="paused"&&v.fence===0&&!v.inflight_request_id&&!v.uncertain_request_id&&Date.now()<until);
       result.step="freshness";
       verify(same(before,await read()));await queue();
       result.step="intake";
       const d=await invoke("/api/discovery/staging/drain",{mode:"commit"});
       result.queued=d.queued;
       verify(d.ok&&d.queued===1&&d.processed===1&&!d.blocked&&!d.rejected&&!d.duplicate&&!d.quarantined);
       result.step="claim readback";
       const b=await read();validateBook(b);
       const q=b["Discovery intake"];
       verify(q.length===2&&q[1][6]==="PENDING"&&decodeIntake(q[1]).digest===row[4]&&same({...before,"Discovery intake":q},b));
       result.step="coordinator";
       const c=await invoke("/api/coordinator/run",{});
       result.committed=c.committed;result.fence=c.leaseFence;
       verify(c.ok&&c.productionWriterAuthority&&c.processed===1&&c.committed===1&&!c.rejected&&!c.blocked);
     }finally{
       result.paused=await pause();clearTimeout(timer);
       console.log("ACT06D_PAUSE",result.paused);
     }
     verify(result.paused);
     result.step="production receipt";
     const r=await fetch(origin+"/api/mutation/receipt?principal=coordinator&requestId="+parsed.payload.requestId,{headers:{Authorization:"Bearer "+config.coordinatorSecret},redirect:"error",cache:"no-store"});
     verify(r.ok&&(await r.json()).status==="COMMITTED");
     result.step="projection";
     const after=await read();validateBook(after);
     verify(after["Discovery intake"].length===2&&after["Discovery intake"][1][6]==="COMMITTED"&&after["Mutation receipts"].length===2&&
       same({...plan.next,"Discovery intake":after["Discovery intake"],"Mutation receipts":after["Mutation receipts"]},after)&&project(after,parsed.command).plan.status==="IDENTICAL_NOOP");
     result.pass=true;result.step="done";return;
   }
   await wait(1000);
 }
}
try{await main()}catch{}
console.log("ACT06D_RESULT",JSON.stringify(result));
if(!result.pass)process.exitCode=1;