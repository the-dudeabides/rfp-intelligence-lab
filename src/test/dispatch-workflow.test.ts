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
