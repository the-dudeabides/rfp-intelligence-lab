// Transport only. Never changes flags, unpauses a writer, follows redirects or retries a POST.
import { pathToFileURL } from "node:url";
const origin="https://rfp-intelligence-lab.vercel.app";
export async function run({token,requestId,rowHash,mode},send=fetch){
  let step="configuration",attempted=false;
  const check=ok=>{if(!ok)throw Error()};
  try{
    check(typeof token==="string"&&/^[!-~]+$/.test(token)&&["preview","commit"].includes(mode)&&
      typeof requestId==="string"&&/^[A-Za-z0-9_-]{8,128}$/.test(requestId)&&
      typeof rowHash==="string"&&/^[a-f0-9]{64}$/.test(rowHash));
    const call=async(path,body)=>{
      const response=await send(origin+path,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(55000),
        headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        ...(body?{method:"POST",body:JSON.stringify(body)}:{method:"GET"})});
      check(response.ok);return response.json();
    };
    step="preview";
    const route="/api/coordinator/controlled-run";
    const p=await call(route,{mode:"preview",requestId});
    check(p.ok===true&&p.mode==="preview"&&p.readOnly===true&&p.requestId===requestId&&p.rowHash===rowHash&&
      /^v1\.[0-9a-f]{64}$/.test(p.proof)&&Number.isSafeInteger(p.expires)&&p.expires>Date.now());
    if(mode==="preview")return {ok:true,requestId,readOnly:true};
    step="commit";attempted=true;
    const r=await call(route,{mode:"commit",requestId,proof:p.proof,expires:p.expires});
    check(r.ok===true&&r.mode==="commit"&&r.requestId===requestId&&r.committed===1&&Number.isSafeInteger(r.fence)&&r.fence>0);
    step="receipt";
    const receipt=await call("/api/mutation/receipt?principal=coordinator&requestId="+requestId);
    check(receipt.status==="COMMITTED"&&receipt.requestId===requestId&&receipt.principal==="coordinator");
    return {ok:true,requestId,committed:1,fence:r.fence,receipt:true};
  }catch{return {ok:false,step,reconcile:attempted}}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [, , requestId,rowHash,mode="preview",...extra]=process.argv;
  const r=await run({token:process.env.RFP_COORDINATOR_SECRET,requestId,rowHash,mode:extra.length?"invalid":mode});
  console.log(JSON.stringify(r));
  if(!r.ok)process.exitCode=1;
}
