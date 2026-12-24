import {finalize} from "./daily-finalizer.server";
import {createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey} from "jose";
import {z} from "zod";
import {controlledRun,verifyAcknowledgement} from "./controlled-run.server";
import {lookupMutationReceipt} from "./ingestion-coordinator.server";
import type {RegistryConfig} from "./registry-config.server";

const issuer="https://token.actions.githubusercontent.com";
const keys=createRemoteJWKSet(new URL(issuer+"/.well-known/jwks"),{timeoutDuration:5000});
const repo="the-dudeabides/rfp-intelligence-lab";
const ref="refs/heads/main";
const input=z.object({
 requestId:z.string().regex(/^[a-zA-Z0-9_-]{8,128}$/),
 rowHash:z.string().regex(/^[a-f0-9]{64}$/),
 mode:z.enum(["preview","commit","audit","supervised","daily"])
}).strict();
type Job=z.infer<typeof input>;
export function audience(job:Job){
 return "https://rfp-intelligence-lab.vercel.app/act06f/"+job.mode+"/"+job.requestId+"/"+job.rowHash;
}

export async function verifyWorker(jwt:string,job:Job,sha:string,getKey:JWTVerifyGetKey=keys){
 if(!/^[a-f0-9]{40}$/.test(sha))throw Error("Release unavailable");
 const {payload:p}=await jwtVerify(jwt,getKey,{issuer,audience:audience(job),algorithms:["RS256"],maxTokenAge:"120s",
   requiredClaims:["exp","iat","jti","run_id","sub"]});
 // Pin the workflow and its source. Never accept an arbitrary branch, caller or rerun.
 const relay=p["event_name"]==="workflow_run";
 if((job.mode==="daily"&&!relay)||(relay&&!["daily","preview","audit"].includes(job.mode))||(job.mode==="supervised"&&p["event_name"]!=="workflow_dispatch")||p.aud!==audience(job)||p["repository"]!==repo||p["repository_id"]!=="1489507662"||
    p["repository_owner_id"]!=="121118587"||p["actor_id"]!=="121118587"||
    p["repository_visibility"]!=="public"||p["ref"]!==ref||p["ref_type"]!=="branch"||
    p["sha"]!==sha||p["workflow_sha"]!==sha||p["run_attempt"]!=="1"||
    p["runner_environment"]!=="github-hosted"||
    p["workflow_ref"]!==repo+"/.github/workflows/rfp-controlled.yml@"+ref||
    !["repository_dispatch","workflow_dispatch","workflow_run"].includes(String(p["event_name"]))||
    (p["job_workflow_ref"]!==undefined&&(p["job_workflow_ref"]!==p["workflow_ref"]||p["job_workflow_sha"]!==sha))||p["environment"]!==undefined)throw Error("Untrusted workflow");
 return relay;
}
function setting(env:unknown,name:string){
 const raw=(env as Record<string,unknown>|undefined)?.[name];
 return (typeof raw==="string"?raw:process.env[name]??"").trim();
}

export async function dispatchWorker(req:Request,env:unknown,config:RegistryConfig){
 const respond=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
 if(req.method!=="POST")return respond(405,{error:"POST required"});
 if(setting(env,"VERCEL_ENV")!=="production"||setting(env,"RFP_RUNNER_PREVIEW_ENABLED")!=="true"||
    setting(env,"RFP_WRITER_AUTHORITY_MODE")!=="supabase"||config.digestDeliveryEnabled||
    ["RFP_ACCEPTANCE_MODE","RFP_WRITER_AUTHORITY_ALLOW_MEMORY","RFP_DIGEST_TEST_SEND_AUTHORIZED",
     "RFP_DIGEST_TEST_GMAIL_AUTHORIZED","RFP_DIGEST_TEST_GMAIL_LIVE"].some(k=>setting(env,k)==="true"))
    return respond(423,{error:"Disabled"});
 const bearer=/^Bearer ([A-Za-z0-9_.-]+)$/.exec(req.headers.get("authorization")??"")?.[1];
 if(!bearer||bearer.length>12000)return respond(401,{error:"Workflow authentication required"});
 if(!req.headers.get("content-type")?.startsWith("application/json"))return respond(415,{error:"JSON required"});
 const job=input.safeParse(await req.json().catch(()=>null));
 if(!job.success)return respond(400,{error:"Invalid request"});
 const {requestId,rowHash,mode}=job.data;
 let relay=false;
 try{relay=await verifyWorker(bearer,job.data,String(setting(env,"VERCEL_GIT_COMMIT_SHA")));}
 catch{return respond(401,{error:"Workflow rejected"});}
 const dailyEnabled=setting(env,"RFP_DAILY_HANDOFF_ENABLED")==="true";
 if((relay&&!dailyEnabled)||(dailyEnabled&&(mode==="commit"||mode==="supervised")))
   return respond(423,{error:"Transport disabled"});
 const binding=setting(env,"RFP_SUPERVISED_INGESTION");
 const supervised=mode==="supervised";
 const recurring=setting(env,"RFP_RECURRING_INGESTION_ENABLED");
 const authorized=()=>{
   if(!supervised)return recurring==="true"&&!binding;
   const issued=binding.split(":")[2]??"";
   const age=Date.now()-Number(issued);
   return (recurring===""||recurring==="false")&&/^\d{13}$/.test(issued)&&
      binding===requestId+":"+rowHash+":"+issued&&age>=0&&age<900000;
 };
 if((supervised||mode==="daily"||mode==="commit")&&(!authorized()||!config.writeEnabled||config.writerMode!=="intelligence"||
   ["RFP_CONTROLLED_INGESTION_ENABLED","RFP_DISCOVERY_STAGING_DRAIN_ENABLED"]
   .some(k=>setting(env,k)!=="true")))return respond(423,{error:"Disabled"});
 let attempted=false;
 try{
   if(requestId.startsWith("mail-")){
     if(!relay||!authorized()||!["preview","daily"].includes(mode))return respond(423,{error:"Invalid closeout route"});
     const outcome=await finalize(config,env,job.data,key=>setting(env,key)).catch(()=>null);
     if(!outcome)return respond(409,{ok:false,reconcile:true,mail:true});
     return respond(200,{ok:true,mode,requestId,readOnly:mode==="preview",mail:true,outcome});
   }
   if(mode==="audit"){
     if(await verifyAcknowledgement(config,env,requestId)!==rowHash)return respond(409,{error:"History mismatch"});
     return respond(200,{ok:true,mode,requestId,readOnly:true,receipt:true});
   }
   const p=await controlledRun(config,env,{mode:"preview",requestId});
   if(!p.readOnly||p.rowHash!==rowHash)return respond(409,{error:"Staging mismatch"});
   if(mode==="preview")return respond(200,{ok:true,mode,requestId,readOnly:true});
   if(mode==="daily"&&(!p.dailyEligible||(!p.publishedBudget&&!p.researchOnly)))return respond(409,{error:"Review required"});
   if(!authorized()||(supervised&&!p.publishedBudget))return respond(423,{error:"Approval required"});
   attempted=true;
   const result=await controlledRun(config,env,{mode:"commit",requestId,proof:p.proof,expires:p.expires},Date.now,authorized);
   if(result.committed!==1)throw Error("Incomplete");
   const receipt=await lookupMutationReceipt(config,"coordinator",requestId,env);
   if(receipt?.status!=="COMMITTED")throw Error("Missing receipt");
   return respond(200,{ok:true,mode,requestId,committed:1,fence:result.fence,receipt:true});
 }catch{return respond(409,{ok:false,reconcile:true,attempted});}
}

