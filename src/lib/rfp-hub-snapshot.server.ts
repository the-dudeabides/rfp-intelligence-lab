import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { registryConfig } from "./registry-config.server";
import { readRange } from "./sheets-registry.server";
import { parseRegistry, lifecycle } from "./registry-model";
import { budgetDisplay, displayReviewDeadline, reviewDisposition } from "./opportunity-review";

const hub="https://hph-command-hub.vercel.app";
const origin="https://rfp-intelligence-lab.vercel.app";
const keys=createRemoteJWKSet(new URL(hub+"/api/hub?action=rfp-jwks"),{timeoutDuration:5000});
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers});

// The assertion is issued only by the authenticated Hub server. It never reaches
// browser JavaScript. The registry's existing allowlist is checked independently.
export async function verifyHubSnapshotAssertion(token:string,allowed:string[],key:JWTVerifyGetKey=keys) {
 const {payload}=await jwtVerify(token,key,{issuer:hub,audience:"rfp-registry-snapshot",algorithms:["EdDSA"],maxTokenAge:"45s",requiredClaims:["exp","iat","sub","jti"]});
 const email=typeof payload.sub==="string"?payload.sub.toLowerCase():"";
 if(payload['provider']!=="auth0"||!email||!allowed.includes(email))throw Error("Unauthorized");
 return email;
}

export function projectHubSnapshot(opportunities:unknown[][],activity:unknown[][],now=new Date()){
 const retrievedAt=now.toISOString();
 const data=parseRegistry({opportunities,activity,qualification:[],runs:[],sources:[],evidence:[],retrievedAt});
 if(data.opportunities.length>1000)throw Error("Registry too large");
 return {schemaVersion:1,retrievedAt,items:data.opportunities.filter(o=>/^RFP-[A-Za-z0-9_-]{1,180}$/.test(o.id)).map(o=>{
  const life=lifecycle(o,now);
  return {id:o.id,budget:budgetDisplay(o,data.activity),deadline:displayReviewDeadline(o.deadline),
   disposition:life==="Active"||life==="Verification"?reviewDisposition(o):life,retrievedAt};
 })};
}

export async function hubSnapshotGateway(req:Request,env:unknown):Promise<Response|null>{
 const url=new URL(req.url);
 if(url.pathname!=="/api/hub/rfp-snapshot")return null;
 if(url.origin!==origin||req.method!=="POST")return json({error:"Method or origin not allowed"},405);
 const config=registryConfig(env);
 if(!config||config.origin!==origin)return json({error:"Registry unavailable",code:"configuration"},503);
 if(!config.machineRefreshToken)return json({error:"Registry read unavailable",code:"refresh_configuration"},503);
 const auth=req.headers.get("authorization")||"";
 if(!/^Bearer [A-Za-z0-9_.-]{30,4000}$/.test(auth))return json({error:"Unauthorized"},401);
 try{await verifyHubSnapshotAssertion(auth.slice(7),config.allowed);}catch{return json({error:"Unauthorized",code:"assertion"},401);}
 try{
  // Request a read-only Google access token even if the existing refresh grant
  // also permits the controlled ingestion workflow.
  const scope="https://www.googleapis.com/auth/spreadsheets.readonly";
  const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),
   headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({
    client_id:config.clientId,client_secret:config.secret,refresh_token:config.machineRefreshToken,grant_type:"refresh_token",scope
   })});
  if(!tokenResponse.ok)return json({error:"Registry read unavailable",code:"token_exchange"},503);
  const t=await tokenResponse.json() as {access_token?:string;scope?:string};
  if(!t.access_token||(t.scope&&t.scope.split(/\s+/).some(s=>s!==scope)))
   return json({error:"Read-only registry authorization unavailable",code:"token_scope"},503);
  const [opportunities,activity]=await Promise.all([
   readRange(config,t.access_token,"Opportunities!A:K"),readRange(config,t.access_token,"Activity!A:D")
  ]);
  if(!opportunities.length||!activity.length)return json({error:"Registry read unavailable",code:"sheet_read"},503);
  return json(projectHubSnapshot(opportunities,activity));
 }catch{return json({error:"Registry read unavailable",code:"projection"},503);}
}
