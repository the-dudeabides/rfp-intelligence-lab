// Read-only. Requires actions:read. Never requests an OIDC token or calls the application.
import {pathToFileURL} from "node:url";
const repo="the-dudeabides/rfp-intelligence-lab";
const eastern=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",year:"numeric",month:"2-digit",day:"2-digit"});
export async function inspect(get,release,now=Date.now()){
 const today=eastern.format(now).slice(0,10);
 if(!/^[a-f0-9]{40}$/.test(release)||eastern.format(now).slice(-5)<"07:00")throw Error("Wrong release or time");
 const {total_count,workflow_runs:runs}=await get("workflows/rfp-controlled.yml/runs?event=workflow_run&branch=main&per_page=100&created=%3E%3D"+today);
 if(total_count!==runs.length)throw Error("Incomplete history");
 const relevant=runs.filter(r=>eastern.format(Date.parse(r.created_at))>=today+" 07:00");
 if(!relevant.length)return "missing";
 let closed=0;
 for(const r of relevant.sort((a,b)=>a.run_number-b.run_number)){
   if(r.head_sha!==release||r.run_attempt!==1||r.event!=="workflow_run"||r.head_branch!=="main"||
      r.actor?.id!==121118587||r.conclusion!=="success"||!Number.isSafeInteger(r.id))return "blocked";
   const {jobs}=await get("runs/"+r.id+"/jobs");
   if(jobs.length!==1||jobs[0].name!=="dispatch"||jobs[0].conclusion!=="success")return "blocked";
   if(jobs[0].steps.some(s=>s.name==="Verified daily closeout"&&s.conclusion==="success"))closed++;
   else if(closed)return "post-close activity";
 }
 return closed===1?"healthy":closed?"multiple closeouts":"missing";
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
   const result=await inspect(async path=>{
     const r=await fetch("https://api.github.com/repos/"+repo+"/actions/"+path,{
       headers:{Authorization:"Bearer "+process.env.GH_TOKEN},redirect:"error",signal:AbortSignal.timeout(10000)});
     if(!r.ok)throw Error();
     return r.json();
   },process.env.GITHUB_SHA);
   console.log(result);
   if(result!=="healthy")process.exitCode=1;
 }catch{console.error("Unable to verify daily closeout");process.exitCode=1}
}
