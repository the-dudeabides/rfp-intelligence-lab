import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {it,expect} from "vitest";

const workflow=readFileSync(".github/workflows/rfp-controlled.yml","utf8");
const script=workflow.split("<<'NODE'\n")[1]!.split("\n          NODE")[0]!;
it("has no timer or checkout",()=>{
 expect(workflow).not.toMatch(/schedule:|uses:|secrets\./);
 expect(workflow).toContain("id-token: write");
});
it.each(["audit","preview","supervised","commit","mismatch","timeout","no-receipt","invalid"])("exercises actual workflow JS with isolated transport %s",scenario=>{
 const mode=["audit","preview","supervised","invalid"].includes(scenario)?scenario:"commit";
 const mock=`
 const scenario=process.env.SCENARIO;
 let calls=0;
 globalThis.fetch=async (url,opts)=>{
   calls++;
   const {REQUEST_ID:requestId,ROW_HASH:rowHash,OPERATION:mode}=process.env;
   const origin="https://rfp-intelligence-lab.vercel.app";
   if(opts.redirect!=="error"||!opts.signal)throw Error();
   if(calls===1&&url.origin==="https://issuer.invalid"&&url.searchParams.get("audience")===origin+"/act06f/"+mode+"/"+requestId+"/"+rowHash)
     return Response.json({value:"x".repeat(150)});
   if(calls!==2||url!==origin+"/api/coordinator/dispatch"||opts.method!=="POST"||
      opts.headers.Authorization!=="Bearer "+"x".repeat(150)||opts.body!==JSON.stringify({requestId,rowHash,mode}))throw Error();
   if(scenario==="timeout")throw Error();
   return Response.json({ok:true,requestId:scenario==="mismatch"?"other":requestId,mode,readOnly:true,receipt:scenario!=="no-receipt",committed:1,fence:2});
 };
 process.on("exit",()=>console.log("calls="+calls));
 `;
 const result=spawnSync(process.execPath,["--input-type=module"],{encoding:"utf8",input:mock+script,env:{
   GITHUB_EVENT_NAME:"workflow_dispatch",SCENARIO:scenario,OPERATION:mode,REQUEST_ID:"req-fixture",ROW_HASH:"a".repeat(64),ACTIONS_ID_TOKEN_REQUEST_URL:"https://issuer.invalid/test",
   ACTIONS_ID_TOKEN_REQUEST_TOKEN:"synthetic"}});
 expect(result.status).toBe(scenario===mode&&mode!=="invalid"?0:1);
 expect(result.stdout).toContain("calls="+(mode==="invalid"?0:2));
 expect(result.stdout+result.stderr).not.toMatch(/xxxxxxxxxx|synthetic/);
});

it.each(["daily","preview","audit","fork","expired","rerun","branch","sha","owner","injection","supervised","commit","stale-release"])("validates workflow_run before requesting identity %s",scenario=>{
 const ok=["daily","preview","audit"].includes(scenario);
 const mode=ok||["supervised","commit"].includes(scenario)?scenario:"daily";
 const requestId="req-daily-test",rowHash="f".repeat(64),sha="a".repeat(40);
 const event={action:"completed",workflow_run:{conclusion:"success",event:"push",run_attempt:scenario==="rerun"?2:1,
   head_repository:{id:1489507662,full_name:scenario==="fork"?"other/repo":"the-dudeabides/rfp-intelligence-lab"},
   actor:{id:scenario==="owner"?0:121118587},triggering_actor:{id:121118587},
   head_branch:scenario==="branch"?"main":"rfp-intake-signal",path:".github/workflows/rfp-signal.yml",
   head_sha:sha,created_at:new Date(Date.now()-(scenario==="expired"?960000:2000)).toISOString(),
   head_commit:{id:scenario==="sha"?"bad":sha,message:["rfph1",mode,scenario==="stale-release"?"bad":sha,requestId,rowHash].join(" ")+(scenario==="injection"?" extra":"")}}};
 const mock=`
 import fs from "node:fs";
 fs.readFileSync=()=>process.env.TEST_EVENT;
 const {syncBuiltinESMExports}=await import("node:module");syncBuiltinESMExports();
 let calls=0;
 globalThis.fetch=async (url,opts)=>{
   calls++;
   if(calls===1&&url.searchParams.get("audience").endsWith("/"+process.env.TEST_MODE+"/req-daily-test/"+"f".repeat(64)))
     return Response.json({value:"x".repeat(150)});
   const data=JSON.parse(opts.body);
   if(data.mode!==process.env.TEST_MODE||data.requestId!=="req-daily-test")throw Error();
   return Response.json({...data,ok:true,readOnly:true,receipt:true,committed:1,fence:4});
 };
 process.on("exit",()=>console.log("calls="+calls));`;
 const r=spawnSync(process.execPath,["--input-type=module"],{encoding:"utf8",input:mock+script,env:{TEST_EVENT:JSON.stringify(event),
   TEST_MODE:mode,GITHUB_EVENT_NAME:"workflow_run",GITHUB_SHA:sha,ACTIONS_ID_TOKEN_REQUEST_URL:"https://issuer.invalid/"}});
 expect(r.status).toBe(ok?0:1);
 expect(r.stdout).toContain("calls="+(ok?2:0));
});

it.each(["digest","personal"].flatMap(kind=>["sent","duplicate","empty","unverified"].map(outcome=>({kind,outcome}))))("only marks verified daily outcomes $kind $outcome",({kind,outcome})=>{
 const requestId="mail-"+kind+"-20261215",sha="a".repeat(40),rowHash="b".repeat(64);
 const event={action:"completed",workflow_run:{conclusion:"success",event:"push",status:"completed",run_attempt:1,
  head_repository:{full_name:"the-dudeabides/rfp-intelligence-lab",id:1489507662},actor:{id:121118587},triggering_actor:{id:121118587},
  head_branch:"rfp-intake-signal",path:".github/workflows/rfp-signal.yml",head_sha:sha,created_at:new Date().toISOString(),
  head_commit:{id:sha,message:["rfph1","daily",sha,requestId,rowHash].join(" ")}}};
 const mock=`
 import fs from "node:fs";
 fs.readFileSync=()=>process.env.EVENT;
 fs.appendFileSync=(_,s)=>console.log(s);
 const {syncBuiltinESMExports}=await import("node:module");syncBuiltinESMExports();
 globalThis.fetch=async url=>Response.json(typeof url==="string"?{ok:true,mail:true,readOnly:false,mode:"daily",
 requestId:process.env.CLOSEOUT,outcome:process.env.OUTCOME}:{value:"x".repeat(150)});`;
 const r=spawnSync(process.execPath,["--input-type=module"],{encoding:"utf8",input:mock+script,env:{EVENT:JSON.stringify(event),
   CLOSEOUT:requestId,OUTCOME:outcome,GITHUB_EVENT_NAME:"workflow_run",GITHUB_SHA:sha,ACTIONS_ID_TOKEN_REQUEST_URL:"https://issuer.invalid/"}});
 expect(r.status).toBe(outcome==="unverified"?1:0);
 expect(r.stdout.includes("closed=true")).toBe(outcome!=="unverified");
});
