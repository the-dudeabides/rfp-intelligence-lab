import test from "node:test";
import assert from "node:assert/strict";
import {run} from "./act-06e-run.mjs";
const options={token:"private-test",requestId:"request-001",rowHash:"a".repeat(64),mode:"commit"};
for(const fault of ["none","preview","changed","lost","receipt","denied","no-token","invalid"]){
 test(fault,async()=>{
   const calls=[];
   const result=await run({...options,...(fault==="no-token"?{token:""}:{}),mode:["preview","invalid"].includes(fault)?fault:"commit"},async(url,init)=>{
     calls.push(init.method);
     assert.equal(init.redirect,"error");
     assert.equal(new URL(url).origin,"https://rfp-intelligence-lab.vercel.app");
     if(fault==="denied")return new Response("",{status:401});
     const requestId=options.requestId;
     if(init.method==="GET")return Response.json({status:fault==="receipt"?"PENDING":"COMMITTED",principal:"coordinator",requestId});
     const {mode}=JSON.parse(init.body);
     if(mode==="preview")return Response.json({mode,ok:true,readOnly:true,requestId,rowHash:fault==="changed"?"b".repeat(64):options.rowHash,proof:"v1."+"c".repeat(64),expires:Date.now()+120000});
     if(fault==="lost")throw Error(options.token);
     return Response.json({ok:true,mode,requestId,committed:1,fence:2});
   });
   assert.equal(result.ok,["none","preview"].includes(fault));
   assert.equal(JSON.stringify(result).includes(options.token),false);
   assert.equal(calls.length,({none:3,preview:1,changed:1,lost:2,receipt:3,denied:1,"no-token":0,invalid:0})[fault]);
   if(!result.ok)assert.equal(result.reconcile,["lost","receipt"].includes(fault));
 });
}
