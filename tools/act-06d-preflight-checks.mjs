import {test} from "node:test";
import assert from "node:assert/strict";
import {check} from "./act-06d-preflight.mjs";
function mock(overrides={}) {
  const replies=[
    {ok:true,authorizedWith:"coordinator",safety:{configuredWriterMode:"paused",configuredAuthorityMode:"supabase",supabaseRpcProbe:"success",administrativePause:true,canonicalWritebackEnabled:false,digestDeliveryEnabled:false,googleMachineTokenExchange:"success",registryReadConnectivity:"success",...overrides}},
    {ok:true,readOnly:true,configured:true,headerValid:true,isolatedFromCanonical:true,stagingWorkbookId:"1m-oUdUJk_WdWO3G3YzewVD71dirY1VCPZ0nlKe8Gxbg",pendingRowCount:1},
    {error:"Receipt not found"},
    {ok:true,mode:"simulate",processed:1,blocked:1,queued:0,rejected:0,quarantined:0,duplicate:0,notes:["ACT06D-FSWVA-001:BLOCKED"]}
  ];
  let n=0;
  return (url,init)=>{
    assert.equal(new URL(url).origin,"https://rfp-intelligence-lab.vercel.app");
    assert.equal(init.redirect,"error");
    assert.equal(init.method,n===3?"POST":"GET");
    if(n===3)assert.deepEqual(JSON.parse(init.body),{mode:"simulate"});
    const i=n++;
    return Response.json(replies[i],{status:i===2?404:200});
  };
}
test("paused proof only",async()=>assert.equal((await check("mock",mock())).ok,true));
for (const [key,value] of Object.entries({administrativePause:false,canonicalWritebackEnabled:true,digestDeliveryEnabled:true,googleMachineTokenExchange:"failure",registryReadConnectivity:"failure"}))
  test(key,async()=>assert.equal((await check("mock",mock({[key]:value}))).ok,false));
test("no provider error or secret in output",async()=>assert.deepEqual(await check("mock",()=>{throw Error("mock")}),{ok:false,step:"coordinator authentication"}));
