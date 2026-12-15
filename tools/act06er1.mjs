import {run} from "./act-06e-run.mjs";
const e=process.env, end=1797342376329;
const origin="https://rfp-intelligence-lab.vercel.app";
const auth={Authorization:"Bearer "+e.RFP_COORDINATOR_SECRET,"Content-Type":"application/json"};
const options={token:e.RFP_COORDINATOR_SECRET,requestId:"req-act06e-shasta-27-12-001",rowHash:"cc5388654f5666adf6db91b3598308c675ddc365bbb5faf486a97ddd1f895674",mode:"preview"};
const report={pass:false,step:"binding"};
const must=x=>{if(!x)throw Error()};
const send=async(url,init)=>{const r=await fetch(url,init);console.log("R1_HTTP",new URL(url).pathname,r.status);return r};
async function main(){
 must(e.VERCEL_ENV==="production"&&e.VERCEL_GIT_COMMIT_REF==="ops/act06e-r1-paused"&&Date.now()<end&&e.RFP_DIGEST_DELIVERY_ENABLED==="false"&&e.RFP_DIGEST_TEST_SEND_AUTHORIZED==="false"&&e.RFP_ENABLE_WRITEBACK==="false"&&e.RFP_WRITER_MODE==="paused"&&e.RFP_APPLICATION_ORIGIN===origin&&e.RFP_SUPABASE_URL.replace(/\/$/,"")==="https://knlbupzwcehswsuaffpj.supabase.co");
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
report.step="disabled commit";
must(s.configuredWriterMode==="paused"&&s.canonicalWritebackEnabled===false);
const disabled=await send(origin+"/api/coordinator/controlled-run",{method:"POST",headers:auth,body:JSON.stringify({mode:"commit",requestId:options.requestId}),redirect:"error"});
must(disabled.status===423);
report.pass=true;report.step="done";
}
try{await main()}catch{}
console.log("R1_RESULT",JSON.stringify(report));if(!report.pass)process.exitCode=1;