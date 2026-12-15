// Node 22+. No dotenv, preview credentials, redirects, write modes or response dumps.
import { pathToFileURL } from "node:url";
const origin = "https://rfp-intelligence-lab.vercel.app";
const stage = "1m-oUdUJk_WdWO3G3YzewVD71dirY1VCPZ0nlKe8Gxbg";
const request = "req-act06d-fswva-20261116-001";

export async function check(token, send = fetch) {
  let step = "production credential missing";
  if (!token || !/^[!-~]+$/.test(token)) return {ok:false,step};
  const call = async (path, status=200, simulate=false) => {
    const response = await send(origin+path,{
      redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000),
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      ...(simulate ? {method:"POST",body:JSON.stringify({mode:"simulate"})} : {method:"GET"})
    });
    if (response.status !== status) throw Error();
    return response.json();
  };
  try {
    step="coordinator authentication";
    const d = await call("/api/coordinator/runtime-auth-diagnostic");
    if (d.ok!==true || d.authorizedWith!=="coordinator") throw Error();
    step="pause and authority";
    const s = d.safety;
    if (s.configuredWriterMode!=="paused" || s.configuredAuthorityMode!=="supabase" ||
        s.supabaseRpcProbe!=="success" || s.administrativePause!==true ||
        s.canonicalWritebackEnabled!==false || s.digestDeliveryEnabled!==false) throw Error();
    step="machine Google token exchange";
    if (s.googleMachineTokenExchange!=="success") throw Error();
    step="registry read";
    if (s.registryReadConnectivity!=="success") throw Error();
    step="staging binding and queue";
    const p=await call("/api/discovery/staging/preflight");
    if (p.ok!==true || p.readOnly!==true || p.configured!==true || p.headerValid!==true ||
        p.isolatedFromCanonical!==true || p.stagingWorkbookId!==stage || p.pendingRowCount!==1) throw Error();
    step="workbook validation and absent receipt";
    const receipt=await call("/api/mutation/receipt?principal=coordinator&requestId="+request,404);
    if (receipt.error!=="Receipt not found") throw Error();
    step="paused staging simulation";
    const r=await call("/api/discovery/staging/drain",200,true);
    if (r.ok!==true || r.mode!=="simulate" || r.processed!==1 || r.blocked!==1 ||
        r.queued!==0 || r.rejected!==0 || r.quarantined!==0 || r.duplicate!==0 ||
        JSON.stringify(r.notes)!=='["ACT06D-FSWVA-001:BLOCKED"]') throw Error();
    return {ok:true,check:"paused preflight only",pending:1,receipt:false,simulation:"BLOCKED",writeCertified:false};
  } catch { return {ok:false,step}; }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const result=await check(process.env.RFP_ACT06D_PRODUCTION_COORDINATOR_SECRET);
  console.log(JSON.stringify(result));
  if(!result.ok) process.exitCode=1;
}
