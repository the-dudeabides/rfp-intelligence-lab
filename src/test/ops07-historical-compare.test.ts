import { describe,expect,it } from "vitest";
import { spawnSync } from "node:child_process";
import { registryHeaders } from "../lib/registry-integrity";
const fixture=()=>{
 const id="RFP-EXAMPLE-FIXTURE",run="RFP-RUN-EXAMPLE",req="req-example",time="2026-01-01T00:00:00.000Z";
 const b={opportunity:[id,"Example issuer","Example service","RFP","2099-01-01","","Not published","Research","Example evidence","https://example.org/rfp",1],qualification:[id,"LAB-US-01 v0.2","UNKNOWN",0,100,0,"RESEARCH","Example"],evidence:[id,"https://example.org/rfp",run,"Example evidence"],activity:[id,1,"Added",run],run:[run,"2026-01-01","LAB-US-01 v0.2",1,"Example"]};
 const registry=Object.fromEntries(Object.entries(registryHeaders).map(([k,h])=>[k,[Array.from(h)]])) as Record<string,unknown[][]>;
 for (const [key,table] of [["opportunity","opportunities"],["qualification","qualification"],["evidence","evidence"],["activity","activity"],["run","runs"]] as const)registry[table]!.push(b[key]);
 const digest=JSON.stringify([run,req,"insert",b]),payload=JSON.stringify({schemaVersion:1,discoveryRunId:run,requestId:req,submittedAt:time,kind:"insert",bundle:b});
 return {registry,staging:[[],[1,"stage",run,req,digest,time,"insert",payload,"","","","ACKED",time,""]],intake:[[],[run+":"+req,run,req,time,"insert",JSON.stringify({command:{kind:"insert",bundle:b},digest}),"COMMITTED"]],receipts:[[],["fixture",req,digest,"COMMITTED","v1."+"a".repeat(64),time]],verifiedManualActivity:[] as unknown[][]};
};
const run=(input:unknown)=>spawnSync(process.execPath,["tools/ops07-historical-compare.mjs"],{input:JSON.stringify(input),encoding:"utf8"});
describe("ops07 offline historical compare",()=>{
 it("compares only original rows and does not claim HMAC verification",()=>{const r=run(fixture());expect(r.status).toBe(0);expect(JSON.parse(r.stdout)).toEqual({stages:1,exactOriginalRows:5,identicalPlans:1,manualAuditNeeded:0,cryptographicHmacVerified:false});});
 it("rejects removed receipt",()=>{const f=fixture();f.receipts.pop();expect(run(f).status).not.toBe(0);});
 it("rejects changed payload",()=>{const f=fixture();f.staging[1]![4]="tampered";expect(run(f).status).not.toBe(0);});
 it("rejects unexpected canonical change",()=>{const f=fixture();f.registry['opportunities']![1]![2]="different";expect(run(f).status).not.toBe(0);});
 it("requires separately audited manual projections",()=>{const f=fixture();f.registry['activity']!.push(["RFP-EXAMPLE-FIXTURE",1,"APP:Decline","APP-EXAMPLE"]);const r=run(f);expect(r.status).toBe(0);expect(JSON.parse(r.stdout).manualAuditNeeded).toBe(1);});
});
