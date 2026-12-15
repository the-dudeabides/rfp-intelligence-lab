import {run} from "./act-06e-run.mjs";
const e=process.env, end=1797342454872;
const origin="https://rfp-intelligence-lab.vercel.app";
const auth={Authorization:"Bearer "+e.RFP_COORDINATOR_SECRET,"Content-Type":"application/json"};
const options={token:e.RFP_COORDINATOR_SECRET,requestId:"req-act06e-shasta-27-12-001",rowHash:"cc5388654f5666adf6db91b3598308c675ddc365bbb5faf486a97ddd1f895674",mode:"preview"};
const report={pass:false,step:"binding"};
const must=x=>{if(!x)throw Error()};
const send=async(url,init)=>{const r=await fetch(url,init);console.log("R1_HTTP",new URL(url).pathname,r.status);return r};
async function main(){
 must(e.VERCEL_ENV==="production"&&e.VERCEL_GIT_COMMIT_REF==="ops/act06er1-supervised-001"&&Date.now()<end&&e.RFP_DIGEST_DELIVERY_ENABLED==="false"&&e.RFP_DIGEST_TEST_SEND_AUTHORIZED==="false"&&e.RFP_ENABLE_WRITEBACK==="false"&&e.RFP_WRITER_MODE==="paused"&&e.RFP_APPLICATION_ORIGIN===origin&&e.RFP_SUPABASE_URL.replace(/\/$/,"")==="https://knlbupzwcehswsuaffpj.supabase.co");
 report.step="diagnostic";
 const d=await fetch(origin+"/api/coordinator/runtime-auth-diagnostic",{headers:auth,redirect:"error",cache:"no-store"});
 const info=await d.json(),s=info.safety;
 must(d.ok&&info.authorizedWith==="coordinator"&&s.administrativePause===true&&s.configuredAuthorityMode==="supabase"&&s.supabaseRpcProbe==="success"&&s.googleMachineTokenExchange==="success"&&s.registryReadConnectivity==="success"&&s.digestDeliveryEnabled===false);
 report.step="preview";
 const pre=await run(options,send);
 must(pre.ok&&pre.readOnly);
 report.step="receipt absent";
 const receipt=await fetch(origin+"/api/mutation/receipt?principal=coordinator&requestId="+options.requestId,{headers:auth,redirect:"error",cache:"no-store"});
 must(receipt.status===404&&(await receipt.json()).error==="Receipt not found");

report.step="window flags";
console.log("R1_FLAGS",s.configuredWriterMode,s.canonicalWritebackEnabled);
must(s.configuredWriterMode==="intelligence"&&s.canonicalWritebackEnabled===true);
const rpc=async(name,body={})=>{
 const key=e.RFP_SUPABASE_SERVICE_ROLE_KEY;
 const r=await fetch("https://knlbupzwcehswsuaffpj.supabase.co/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(4500)});
 must(r.ok);const value=await r.json();must(value.ok===true);return value;
};
const state=()=>rpc("rfp_writer_authority_readiness");
const pause=async()=>{
 for(let i=0;i<3;i++){
  try{
    const v=await rpc("rfp_set_administrative_pause",{p_paused:true,p_now_ms:Date.now()});
    if(v.administrative_pause===true&&(await state()).administrative_pause===true)return true;
  }catch{}
 }
 return false;
};
const idle=v=>v.fence===1&&v.mode==="paused"&&!v.inflight_request_id&&!v.uncertain_request_id;
const initial=await state();
must(idle(initial)&&initial.administrative_pause===true);
const until=Math.min(Date.now()+135000,end-60000);
must(until>Date.now()+30000);
console.log("R1_WAIT",until);
report.step="manual release";
while(Date.now()<until){
 const v=await state();
 if(v.administrative_pause===false){
   const timer=setTimeout(()=>void pause(),48000);
   try{
     must(idle(v)&&Date.now()<until);
     report.step="controlled transport";
     const result=await run({...options,mode:"commit"},async(url,init)=>{
       if(init.method==="GET"){
         report.paused=await pause();
         must(report.paused);
         console.log("R1_PAUSED",true);
       }
       return send(url,init);
     });
     report.result=result;
     must(result.ok&&result.receipt&&result.committed===1);
   }finally{
     if(!report.paused)report.paused=await pause();
     clearTimeout(timer);
   }
   must(report.paused);
   break;
 }
 await new Promise(resolve=>setTimeout(resolve,1000));
}
must(report.result?.ok);
report.pass=true;report.step="done";
}
try{await main()}catch{}
console.log("R1_RESULT",JSON.stringify(report));if(!report.pass)process.exitCode=1;