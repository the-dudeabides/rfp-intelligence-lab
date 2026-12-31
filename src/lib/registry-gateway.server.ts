import { enter, identity, clearFlow, denied } from './hub-oidc.server';
import { viewerPreferenceKey } from './viewer-preference-key.server';
import { registryIntegrity } from "./registry-integrity";
import { scopeEnrichments } from "./scope-enrichment-catalog";
import { latestDecisionRun } from "./decision-state";
import { timeframeEvent, latestTimeframeReport, validTimeframeReport } from "./timeframe-report";
import { budgetEvent, latestBudgetReport, validBudgetReport, noteEvent, latestManualNote, validManualNote, scopeDetail, reviewStaffing } from "./opportunity-review";
import { allowedDecisionActions, parseRegistry, lifecycle, type PursuitAction } from "./registry-model";
import { digestReturnTo } from "./email-deep-link";
import { withAuthoritativeCanonicalMutation } from "./canonical-mutation.server";
import { serveProposalLifecycle } from "./proposal-lifecycle.server";
import { serveAccountFilterPresets } from "./account-filter-presets.server";
import { writerAuthorityConfigFromEnv, createWriterAuthorityStore } from "./writer-authority.server";
import { runWriterSafetyPreflight } from "./writer-safety-preflight.server";
import { registryConfig as fullRegistryConfig } from "./registry-config.server";
import { parseWriterCoordinationRows } from "./sheets-registry.server";
import { sharingAvailable, shareOpportunity } from "./opportunity-share.server";
import { EMAIL_DECISION_PATH, handleEmailDecision } from "./email-decision.server";
// Server-only OAuth gateway. No credentials or tokens are returned to client JavaScript.
type Config = { clientId: string; secret: string; sheet: string; redirect: string; allowed: string[]; writeEnabled:boolean; writerMode:string };
type Session = { token: string; email: string; exp: number; writable?:boolean };
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
function config(env: unknown): Config | null {
  const full = fullRegistryConfig(env);
  if (!full) return null;
  return {
    clientId: full.clientId,
    secret: full.secret,
    sheet: full.sheet,
    redirect: full.redirect,
    allowed: full.allowed,
    writeEnabled: full.writeEnabled,
    writerMode: full.writerMode,
  };
}
async function key(c:Config) {
  return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("rfp-session-v1:"+c.secret)),{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function seal(c:Config,value:unknown) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:"AES-GCM",iv},await key(c),enc.encode(JSON.stringify(value)));
  return b64(iv)+"."+b64(new Uint8Array(data));
}
async function open(c:Config,value:string) {
  try {const [iv,data]=value.split("."); if(!iv||!data)return null;
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv)},await key(c),unb64(data))));
  } catch {return null;}
}
function cookie(req:Request,name:string){return (req.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="))?.slice(name.length+1)||"";}
function set(name:string,value:string,max:number){return name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+max;}
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
function json(value:unknown,status=200){return Response.json(value,{status,headers});}
function redirect(url:string,cookies:string[]=[]){const h=new Headers({...headers,Location:url});for(const c of cookies)h.append("Set-Cookie",c);return new Response(null,{status:303,headers:h});}
// The durable authority serializes mutations. An active advisory Sheets lease or
// an unavailable coordination row also blocks manual decisions.
async function coordinationMode(c:Config,auth:Record<string,string>,now:number,env:unknown){
  const authority=createWriterAuthorityStore(env);
  const authorityMode=await authority.effectiveAppWriterMode(c.writerMode,now);
  const row=await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(c.sheet)+"/values/"+encodeURIComponent("Writer coordination!A:G")+"?valueRenderOption=UNFORMATTED_VALUE",{headers:auth});
  if(!row.ok)return "paused";
  const coordination=parseWriterCoordinationRows((await row.json() as {values?:unknown[][]}).values||[]);
  if(!coordination || !["paused","manual","intelligence"].includes(coordination.mode))return "paused";
  if(coordination.expiresAtMs>now)return "paused";
  return authorityMode;
}
// Intelligence is the normal configured mode for discovery. Manual decisions
// still need their own exclusive authority session before reading or writing.
function permitsDecisionMode(mode:string){return mode==="manual"||mode==="intelligence";}
async function googleGrant(c:Config,returnTo:string,hubEmail?:string,silent=false){
      const state=random(), verifier=random();
      const challenge=b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(verifier))));
      const target=new URL("https://accounts.google.com/o/oauth2/v2/auth");
      target.search=new URLSearchParams({client_id:c.clientId,redirect_uri:c.redirect,response_type:"code",scope:"openid email https://www.googleapis.com/auth/"+(c.writeEnabled?"spreadsheets":"spreadsheets.readonly"),state,code_challenge:challenge,code_challenge_method:"S256",...(hubEmail?{login_hint:hubEmail,...(silent?{prompt:"none"}:{})}:{prompt:"select_account"})}).toString();
      return redirect(target.toString(),[clearFlow,set("__Host-rfp-flow",await seal(c,{state,verifier,exp:Date.now()+600000,returnTo,hubEmail,silent}),600),set("__Host-rfp-session","",0)]);
}

export async function registryGateway(req:Request,env:unknown,trustedEmailDecision=false):Promise<Response|null>{
  const url=new URL(req.url), path=url.pathname;
  if(!["/api/hub/enter","/api/hub/callback","/api/auth/google","/api/auth/google/callback","/api/auth/logout","/api/registry","/api/registry/decision","/api/registry/share","/api/registry/team","/api/registry/presets","/api/registry/proposals",EMAIL_DECISION_PATH].includes(path))return null;
  const c=config(env);
  if(!c)return json({error:"Registry configuration incomplete"},503);
  if(url.origin!==new URL(c.redirect).origin)return json({error:"Use the configured application origin"},403);
  try{
    if(path==="/api/hub/enter" || path==="/api/hub/callback"){
      try {
        if(path==="/api/hub/enter")return await enter(req);
        const email=await identity(req);
        if(!c.allowed.includes(email))return denied();
        const prior=await open(c,cookie(req,"__Host-rfp-session")) as Session|null;
        if(prior && prior.email===email && prior.token && prior.exp>Date.now()+30000 && (!c.writeEnabled||prior.writable))
          return redirect("/",[clearFlow,set("__Host-rfp-flow","",0)]);
        // The user's own Google grant is required. Never use the automation credential.
        return await googleGrant(c,"/",email,true);
      }catch{return denied()}
    }
    if(path==="/api/auth/google" && req.method==="GET"){
      const targets=url.searchParams.getAll("returnTo");
      const returnTo=targets.length===1?digestReturnTo(targets[0]):"/";
      return await googleGrant(c,returnTo);
    }
    if(path==="/api/auth/google/callback" && req.method==="GET"){
      const flow=await open(c,cookie(req,"__Host-rfp-flow")), code=url.searchParams.get("code"), state=url.searchParams.get("state");
      if(flow?.silent && flow.hubEmail && flow.state===state && flow.exp>Date.now() && c.allowed.includes(flow.hubEmail) &&
         ["login_required","interaction_required","consent_required","account_selection_required","access_denied"].includes(url.searchParams.get("error")||""))
        return await googleGrant(c,"/",flow.hubEmail,false);
      if(!flow || !code || !state || flow.state!==state || flow.exp<=Date.now())return json({error:"Invalid or expired sign-in"},400);
      const exchange=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:c.clientId,client_secret:c.secret,redirect_uri:c.redirect,grant_type:"authorization_code",code_verifier:flow.verifier})});
      if(!exchange.ok)return json({error:"Google authorization failed"},401);
      const tokens=await exchange.json() as {access_token?:string;expires_in?:number;scope?:string};
      if(!tokens.access_token || !tokens.expires_in)return json({error:"Invalid Google authorization"},401);
      const info=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:"Bearer "+tokens.access_token}});
      if(!info.ok)return json({error:"Identity verification failed"},401);
      const user=await info.json() as {email?:string;email_verified?:boolean};
      const email=user.email?.trim().toLowerCase()||"";
      if(user.email_verified!==true || !c.allowed.includes(email) || (flow.hubEmail && flow.hubEmail!==email))return json({error:"Account not authorized"},403);
      const ttl=Math.min(3600,Math.floor(tokens.expires_in)-30);
      if(ttl<=0)return json({error:"Authorization expired"},401);
      return redirect(digestReturnTo(flow.returnTo),[set("__Host-rfp-flow","",0),set("__Host-rfp-session",await seal(c,{token:tokens.access_token,email,writable:c.writeEnabled&&tokens.scope?.split(" ").includes("https://www.googleapis.com/auth/spreadsheets")===true,exp:Date.now()+ttl*1000}),ttl)]);
    }
    if(path==="/api/auth/logout" && req.method==="POST"){
      if(req.headers.get("origin")!==url.origin)return json({error:"Invalid origin"},403);
      return redirect("/",[set("__Host-rfp-session","",0),set("__Host-rfp-flow","",0)]);
    }
    if(path===EMAIL_DECISION_PATH){
      const sessionValue=cookie(req,"__Host-rfp-session");
      const session=await open(c,sessionValue) as Session|null;
      return await handleEmailDecision(req,session,sessionValue,c.allowed,c.writeEnabled,{seal:value=>seal(c,value),open:value=>open(c,value)},body=>registryGateway(new Request(url.origin+"/api/registry/decision",{method:"POST",headers:{origin:url.origin,"Content-Type":"application/json",cookie:"__Host-rfp-session="+sessionValue},body:JSON.stringify(body)}),env,true));
    }
    if(path==="/api/registry/share" && req.method==="POST"){
      if(req.headers.get("origin")!==url.origin)return json({error:"Invalid origin"},403);
      const s=await open(c,cookie(req,"__Host-rfp-session")) as Session|null;
      if(!s||typeof s.token!=="string"||!Number.isFinite(s.exp)||s.exp<=Date.now()||!c.allowed.includes(s.email))return json({error:"Sign in required"},401);
      const full=fullRegistryConfig(env);
      if(!full||!sharingAvailable(full,env,s.email))return json({error:"Opportunity sharing unavailable for this account"},403);
      if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
      let body:unknown;
      try{const raw=await req.text();if(raw.length>16000)return json({error:"Share request too large"},413);body=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
      return await shareOpportunity(full,env,s,body,{seal:value=>seal(c,value),open:value=>open(c,value)});
    }
    if(path==="/api/registry/team" && req.method==="POST"){
      if(req.headers.get("origin")!==url.origin)return json({error:"Invalid origin"},403);
      const s=await open(c,cookie(req,"__Host-rfp-session")) as Session|null;
      if(!s||typeof s.token!=="string"||!Number.isFinite(s.exp)||s.exp<=Date.now()||!c.allowed.includes(s.email))return json({error:"Sign in required"},401);
      if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
      let body:{id?:unknown;action?:unknown;revision?:unknown;signature?:unknown;assignments?:unknown};
      try{const raw=await req.text();if(raw.length>16000)return json({error:"Team request too large"},413);body=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
      if(!body||typeof body.id!=="string"||!/^RFP-[A-Za-z0-9_-]{1,180}$/.test(body.id)||!["load","save"].includes(String(body.action)))return json({error:"Invalid team request"},400);
      if(body.action==="save"&&(!Array.isArray(body.assignments)||body.assignments.length<1||body.assignments.length>20||typeof body.signature!=="string"||!/^[a-f0-9]{64}$/.test(body.signature)||!(body.revision===null||Number.isSafeInteger(body.revision))))return json({error:"Reload the team before saving."},400);
      const target=new URL("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(c.sheet)+"/values:batchGet");
      for(const range of ["Opportunities!A:K","Qualification!A:H","Search runs!A:E","Sources!A:C","Activity!A:D","Evidence!A:D"])target.searchParams.append("ranges",range);
      target.searchParams.set("valueRenderOption","UNFORMATTED_VALUE");
      const result=await fetch(target,{headers:{Authorization:"Bearer "+s.token}});
      if(!result.ok)return json({error:"Registry unavailable. Sign in again if necessary."},result.status===401?401:502);
      const values=await result.json() as {valueRanges?:{values?:unknown[][]}[]};
      if(values.valueRanges?.length!==6)return json({error:"Registry schema unavailable"},502);
      const snapshot={opportunities:values.valueRanges[0]?.values||[],qualification:values.valueRanges[1]?.values||[],runs:values.valueRanges[2]?.values||[],sources:values.valueRanges[3]?.values||[],activity:values.valueRanges[4]?.values||[],evidence:values.valueRanges[5]?.values||[]};
      if(registryIntegrity(snapshot).length)return json({error:"Registry integrity check failed"},409);
      const registry=parseRegistry({...snapshot,scopeEnrichments:scopeEnrichments(snapshot.opportunities),retrievedAt:new Date().toISOString()});
      const o=registry.opportunities.find(o=>o.id===body.id);
      if(!o||!["Active","Verification"].includes(lifecycle(o,new Date())))return json({error:"Active opportunity unavailable"},404);
      const workload=req.headers.get("x-vercel-oidc-token")||process.env["VERCEL_OIDC_TOKEN"];
      if(!workload)return json({error:"Team Builder connection unavailable. Use Open Team Builder."},503);
      const detail=scopeDetail(o);
      const context={id:o.id,issuer:o.issuer.slice(0,200),scope:(detail.overview+" "+detail.components.join(" ")).trim().slice(0,2000),roles:reviewStaffing(o,registry.activity).roles};
      const bridge=await fetch("https://hph-command-hub.vercel.app/api/hub?action=rfp-team",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+workload},body:JSON.stringify({email:s.email.toLowerCase(),context,action:body.action,revision:body.revision,signature:body.signature,assignments:body.assignments}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(50000)});
      const value=await bridge.json().catch(()=>null);
      if(!bridge.ok)return json({error:typeof value?.error==="string"?value.error.slice(0,250):"Team Builder unavailable. Reload before retrying."},[400,401,403,404,409,503].includes(bridge.status)?bridge.status:502);
      if(value?.opportunityId!==o.id||!Array.isArray(value.roles)||!Array.isArray(value.directory)||typeof value.signature!=="string")return json({error:"Team identity could not be verified."},502);
      return json(value);
    }
    if(path==="/api/registry/decision" && req.method==="POST"){
      if(req.headers.get("origin")!==url.origin)return json({error:"Invalid origin"},403);
      const s=await open(c,cookie(req,"__Host-rfp-session")) as Session|null;
      if(!s||typeof s.token!=="string"||!Number.isFinite(s.exp)||s.exp<=Date.now()||!c.allowed.includes(s.email))return json({error:"Sign in required"},401);
      if(!c.writeEnabled||s.writable!==true)return json({error:"Write authorization required"},403);
      if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
      let body:{id?:unknown;action?:unknown;requestId?:unknown;expectedVersion?:unknown;expectedDecisionRun?:unknown;budgetReport?:unknown;expectedBudgetRun?:unknown;manualNote?:unknown;expectedNoteRun?:unknown;timeframeReport?:unknown;expectedTimeframeRun?:unknown};
      try{body=await req.json();}catch{return json({error:"Invalid JSON"},400);}
      if(!body||typeof body!=="object"||typeof body.requestId!=="string"||!/^[a-f0-9-]{36}$/i.test(body.requestId)||typeof body.expectedVersion!=="number"||!Number.isInteger(body.expectedVersion)||body.expectedVersion<1)return json({error:"Invalid request ID"},400);
      if(typeof body.id!=="string"||!/^RFP-[A-Za-z0-9_-]{1,180}$/.test(body.id)||typeof body.action!=="string"||!["Archive","Restore","Shortlist","Pursue","Decline","Budget","Note","Timeframe"].includes(body.action))return json({error:"Invalid decision"},400);
      if(body.action==="Budget"&&(!validBudgetReport(body.budgetReport)||(body.expectedBudgetRun!==null&&(typeof body.expectedBudgetRun!=="string"||!body.expectedBudgetRun.startsWith("BUDGET-")))))return json({error:"Invalid budget report"},400);
      if(body.action==="Note"&&(!validManualNote(body.manualNote)||(body.expectedNoteRun!==null&&(typeof body.expectedNoteRun!=="string"||!body.expectedNoteRun.startsWith("NOTE-")))))return json({error:"Invalid note"},400);
      if(body.action==="Timeframe"&&(!validTimeframeReport(body.timeframeReport)||(body.expectedTimeframeRun!==null&&(typeof body.expectedTimeframeRun!=="string"||!body.expectedTimeframeRun.startsWith("TIMEFRAME-")))))return json({error:"Invalid timeframe report"},400);
      const event=body.action==="Timeframe"&&validTimeframeReport(body.timeframeReport)?timeframeEvent(body.timeframeReport):body.action==="Budget"&&validBudgetReport(body.budgetReport)?budgetEvent(body.budgetReport):body.action==="Note"&&validManualNote(body.manualNote)?noteEvent(body.manualNote):"APP:"+body.action;
      if(body.expectedDecisionRun!==null && (typeof body.expectedDecisionRun!=="string"||!body.expectedDecisionRun.startsWith("APP-")))return json({error:"Refresh to review the current decision"},400);
      const allowMemory=String((env as Record<string,unknown>)?.["RFP_WRITER_AUTHORITY_ALLOW_MEMORY"]??process.env["RFP_WRITER_AUTHORITY_ALLOW_MEMORY"]??"")==="true";
      const registryCfg=fullRegistryConfig(env)??{origin:new URL(c.redirect).origin,...c,digestRecipients:[],intakeSecret:"",coordinatorSecret:"",machineRefreshToken:"",digestDeliveryEnabled:false,digestFromEmail:"",digestTestRecipient:"",digestTestSendAuthorized:false,digestTestGmailAuthorized:false,discoveryStagingSheet:""};
      const decisionPreflight=await runWriterSafetyPreflight(env,registryCfg,{requireOperationalSupabase:true,requireWriteback:true,allowIsolatedMemoryAuthority:allowMemory});
      if(!decisionPreflight.ok)return json({error:decisionPreflight.reasons.join("; ")||"Writer safety preflight failed"},423);
      const auth={Authorization:"Bearer "+s.token};
      const writerMode=await coordinationMode(c,auth,Date.now(),env);
      if(!permitsDecisionMode(writerMode))return json({error:"Registry writes paused for coordination"},423);
      const authority=decisionPreflight.authority;
      const acquired=await authority.tryAcquire({owner:"manual:"+s.email+":"+crypto.randomUUID(),windowId:body.requestId,mode:"manual",ttlMs:120000,now:Date.now()});
      if(!acquired.ok)return json({error:"Writer busy or paused. Refresh before retrying."},423);
      // A possibly committed mutation must remain quarantined until reconciled.
      let releaseSafe=true;
      try {
      const root="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(c.sheet)+"/values/";
      const target=new URL("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(c.sheet)+"/values:batchGet");
      for(const range of ["Opportunities!A:K","Qualification!A:H","Search runs!A:E","Sources!A:C","Activity!A:D","Evidence!A:D"])target.searchParams.append("ranges",range);
      target.searchParams.set("valueRenderOption","UNFORMATTED_VALUE");
      const lookup=await fetch(target,{headers:auth});
      if(!lookup.ok)return json({error:"Registry unavailable"},502);
      const batch=await lookup.json() as {valueRanges?:{values?:unknown[][]}[]};
      if(batch.valueRanges?.length!==6)return json({error:"Registry schema unavailable"},409);
      const snap={opportunities:batch.valueRanges[0]?.values||[],qualification:batch.valueRanges[1]?.values||[],runs:batch.valueRanges[2]?.values||[],sources:batch.valueRanges[3]?.values||[],activity:batch.valueRanges[4]?.values||[],evidence:batch.valueRanges[5]?.values||[]};
      if(registryIntegrity(snap).length)return json({error:"Registry integrity check failed"},409);
      const matches=snap.opportunities.slice(1).filter(r=>r[0]===body.id);
      if(matches.length!==1)return json({error:"Record missing or ambiguous"},409);
      const a=snap.activity;
      const suffix="-"+body.requestId;
      const prior=a?.slice(1).filter(row=>typeof row[3]==="string"&&(row[3].startsWith("APP-")||row[3].startsWith("BUDGET-")||row[3].startsWith("NOTE-")||row[3].startsWith("TIMEFRAME-"))&&row[3].endsWith(suffix))??[];
      if(prior.length){if(prior.every(row=>row[0]===body.id&&row[2]===event))return json({ok:true,run:prior[0]?.[3],replayed:true});return json({error:"Request ID conflict"},409);}
      if(matches[0]?.[10]!==body.expectedVersion)return json({error:"Opportunity changed; refresh before retrying"},409);
      if(latestDecisionRun(snap.activity,body.id)!==body.expectedDecisionRun)return json({error:"Decision changed; refresh before retrying"},409);
      // Lifecycle/action compatibility is enforced here, not only by hidden UI buttons.
      // It uses the same parser and lifecycle rules as the dashboard, on the snapshot just read.
      const transitionAt=new Date();
      let permitted:PursuitAction[]=[];
      try{
        const current=parseRegistry({...snap,retrievedAt:transitionAt.toISOString()}).opportunities.filter(o=>o.id===body.id);
        if(current.length===1&&current[0]){
          const existing=latestDecisionRun(snap.activity,body.id);
          if(trustedEmailDecision&&existing&&current[0].decision===body.action)return json({ok:true,run:existing,replayed:true});
          permitted=allowedDecisionActions(current[0],transitionAt);
          // An already recorded, still-permitted action is a no-op, even with a fresh request ID.
          // Preserve exact version/run validation, writer coordination and lifecycle guards.
          if(existing&&current[0].decision===body.action&&permitted.some(action=>action===body.action))return json({ok:true,run:existing,replayed:true});
        }
      }catch{return json({error:"Registry schema unavailable"},409);}
      if(body.action==="Timeframe"){
        if(!permitted.includes("Pursue")||(latestTimeframeReport(a,body.id)?.run??null)!==body.expectedTimeframeRun)return json({error:"Timeframe changed or unavailable; refresh before retrying"},409);
      }else if(body.action==="Note"){
        if(!permitted.some(a=>a==="Pursue")||(latestManualNote(a,body.id)?.run??null)!==body.expectedNoteRun)return json({error:"Note changed or unavailable; refresh before retrying"},409);
      }else if(body.action==="Budget"){
        if(!permitted.length||!permitted.some(a=>a==="Pursue")||(latestBudgetReport(a,body.id)?.run??null)!==body.expectedBudgetRun)return json({error:"Budget changed or unavailable; refresh before retrying"},409);
      }else if(!permitted.some(action=>action===body.action))return json({error:"Decision not available for this record's current lifecycle; refresh before retrying"},409);
      const run=(body.action==="Budget"?"BUDGET-":body.action==="Note"?"NOTE-":body.action==="Timeframe"?"TIMEFRAME-":"APP-")+new Date().toISOString()+suffix;
      const opportunityVersion=matches[0]?.[10];
      releaseSafe=false;
      const canonical=await withAuthoritativeCanonicalMutation(authority,acquired.session,body.requestId,()=>Date.now(),async()=>{
        if(opportunityVersion===undefined)return false;
        const result=await fetch(root+encodeURIComponent("Activity!A:D")+":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS",{method:"POST",headers:{...auth,"Content-Type":"application/json"},body:JSON.stringify({values:[[body.id,opportunityVersion,event,run]]})});
        if(!result.ok)return false;
        const check=await fetch(root+encodeURIComponent("Activity!A:D")+"?valueRenderOption=UNFORMATTED_VALUE",{headers:auth});
        if(!check.ok)return false;
        const verified=(await check.json() as {values?:unknown[][]}).values?.filter(row=>row[3]===run&&row[0]===body.id&&row[1]===body.expectedVersion&&row[2]===event)??[];
        return verified.length===1;
      });
      releaseSafe=canonical.outcome!=="uncertain"&&canonical.outcome!=="in_flight";
      if(canonical.outcome==="in_flight")return json({error:canonical.reason||"Decision still in flight; retry after completion"},409);
      if(canonical.outcome==="committed_replay"){
        const replayCheck=await fetch(root+encodeURIComponent("Activity!A:D")+"?valueRenderOption=UNFORMATTED_VALUE",{headers:auth});
        if(!replayCheck.ok)return json({error:"Registry unavailable"},502);
        const replayActivity=(await replayCheck.json() as {values?:unknown[][]}).values;
        const replayRows=replayActivity?.slice(1).filter(row=>typeof row[3]==="string"&&row[3].endsWith(suffix))??[];
        if(replayRows.length&&replayRows.every(row=>row[0]===body.id&&row[2]===event))return json({ok:true,run:replayRows[0]?.[3],replayed:true});
        return json({error:"Committed authority replay without registry confirmation; reconcile before retrying"},502);
      }
      if(canonical.outcome==="blocked")return json({error:canonical.reason||"Registry writes paused for coordination"},423);
      if(canonical.outcome==="uncertain")return json({error:canonical.reason||"Decision not confirmed; reconcile before retrying"},502);
      const released=await authority.release(acquired.session,Date.now());
      releaseSafe=false;
      if(!released.ok)return json({error:"Decision committed but writer release failed; reconcile before retrying"},502);
      return json({ok:true,run});
      } finally {
        if(releaseSafe)await authority.release(acquired.session,Date.now()).catch(()=>{});
      }
    }
    if(path==="/api/registry/proposals"){
      const s=await open(c,cookie(req,"__Host-rfp-session")) as Session|null;
      if(!s || typeof s.token!=="string" || !Number.isFinite(s.exp) || s.exp<=Date.now() || !c.allowed.includes(s.email))return json({error:"Sign in required"},401);
      if(req.headers.get("X-RFP-Preference-Account")!==await viewerPreferenceKey(s.email,c.secret))return json({error:"Account changed; reload"},403);
      if(req.method!=="GET"&&req.method!=="POST")return json({error:"Method not allowed"},405);
      if(req.method==="POST"&&req.headers.get("origin")!==url.origin)return json({error:"Invalid origin"},403);
      // Read the same canonical registry as the workspace; never acquire a discovery writer or perform registry mutations.
      const read=await registryGateway(new Request(url.origin+"/api/registry",{headers:{cookie:req.headers.get("cookie")||""}}),env);
      if(!read?.ok)return json({error:"Registry unavailable"},503);
      const snapshot=await read.json();
      if(!Array.isArray(snapshot.integrityIssues)||snapshot.integrityIssues.length)return json({error:"Registry integrity check failed"},409);
      const canonical=parseRegistry(snapshot);
      const backend=writerAuthorityConfigFromEnv(env);
      const bindings=env&&typeof env==="object"?env as Record<string,unknown>:{};
      const setting=(key:string)=>typeof bindings[key]==="string"?String(bindings[key]).trim():typeof process!=="undefined"?(process.env[key]||"").trim():"";
      const enableDetails=setting("RFP_PROPOSAL_V2_ENABLED")==="true";
      // The explicit project URL is a second independent deployment gate.
      // Never select another backend or fall back after a requested v2 enablement.
      if(enableDetails&&(!backend.supabaseUrl||setting("RFP_PROPOSAL_V2_EXPECTED_SUPABASE_URL")!==backend.supabaseUrl))return json({error:"Proposal details backend not certified"},503);
      return serveProposalLifecycle(req,backend,{actor:s.email,account:await viewerPreferenceKey(s.email,c.secret),canWrite:c.writeEnabled&&s.writable===true,canonicalIds:new Set(canonical.opportunities.map(o=>o.id))},new Date(),enableDetails);
    }
    if(path==="/api/registry/presets"){
      const s=await open(c,cookie(req,"__Host-rfp-session")) as Session|null;
      if(!s || typeof s.token!=="string" || !Number.isFinite(s.exp) || s.exp<=Date.now() || !c.allowed.includes(s.email))return json({error:"Sign in required"},401);
      if(req.headers.get("X-RFP-Preference-Account")!==await viewerPreferenceKey(s.email,c.secret))return json({error:"Account changed; reload and sign in again"},403);
      return serveAccountFilterPresets(req,s.email,writerAuthorityConfigFromEnv(env));
    }
    if(path==="/api/registry" && req.method==="GET"){
      const s=await open(c,cookie(req,"__Host-rfp-session")) as Session|null;
      if(!s || typeof s.token!=="string" || !Number.isFinite(s.exp) || s.exp<=Date.now() || !c.allowed.includes(s.email))return json({error:"Sign in required"},401);
      const writerMode=await coordinationMode(c,{Authorization:"Bearer "+s.token},Date.now(),env);
      const target=new URL("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(c.sheet)+"/values:batchGet");
      for(const range of ["Opportunities!A:K","Qualification!A:H","Search runs!A:E","Sources!A:C","Activity!A:D","Evidence!A:D"])target.searchParams.append("ranges",range);
      target.searchParams.set("valueRenderOption","UNFORMATTED_VALUE");
      const result=await fetch(target,{headers:{Authorization:"Bearer "+s.token}});
      if(!result.ok)return json({error:result.status===401?"Sign in again":"Registry unavailable"},result.status===401?401:502);
      const data=await result.json() as {valueRanges?:{values?:unknown[][]}[]};
      if(data.valueRanges?.length!==6)return json({error:"Registry schema unavailable"},502);
      const snapshot={opportunities:data.valueRanges[0]?.values||[],qualification:data.valueRanges[1]?.values||[],runs:data.valueRanges[2]?.values||[],sources:data.valueRanges[3]?.values||[],activity:data.valueRanges[4]?.values||[],evidence:data.valueRanges[5]?.values||[]};
      const issues=registryIntegrity(snapshot);
      const viewerName=s.email.replace(/[+@].*$/,"").replace(/[._-]+/g," ").replace(/\b\w/g,c=>c.toUpperCase());
      const full=fullRegistryConfig(env);
      return json({viewerName,viewerPreferenceKey:await viewerPreferenceKey(s.email,c.secret),shareEnabled:!!full&&sharingAvailable(full,env,s.email)&&issues.length===0,retrievedAt:new Date().toISOString(),...snapshot,scopeEnrichments:issues.length===0?scopeEnrichments(snapshot.opportunities):[],integrityIssues:issues,writerMode,writable:c.writeEnabled&&s.writable===true&&permitsDecisionMode(writerMode)&&issues.length===0});
    }
    return json({error:"Method not allowed"},405);
  }catch{return json({error:"Registry or authorization unavailable"},502);}
}

