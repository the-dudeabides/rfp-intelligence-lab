import {it,expect} from "vitest";
import {spawnSync} from "node:child_process";
import {registryHeaders} from "../lib/registry-integrity";
import {discoveryStagingQueueHeaders} from "../lib/coordination-contract";

it("converts an rfph1 report to exactly one staging request and verifies independent readback",()=>{
 const lead={id:"RFP-FIXTURE-01",issuer:"Synthetic nonprofit",scope:"Planning",source:"https://example.org/fixture",deadline:new Date(Date.now()+86400000).toISOString(),verifiedAt:new Date().toISOString(),usd:50000,basis:"ceiling USD",caveats:"Fixture",qualification:"Test",evidence:"Mock only",issuerVerified:true,amendmentsChecked:true,inScope:true};
 const report={schema:"rfph1",status:"complete",leads:[lead],holds:[]};
 const staging:unknown[][]=[[...discoveryStagingQueueHeaders]];
 const registry=Object.fromEntries(Object.entries(registryHeaders).map(([k,v])=>[k,[v]]));
 const run=(mode:string,ok=true)=>{
   const r=spawnSync(process.execPath,["--experimental-strip-types","tools/act-06h-handoff.mjs",mode],{encoding:"utf8",
     input:JSON.stringify({release:"d".repeat(40),report,staging,registry,id:lead.id})});
   expect(r.status===0,r.stderr.slice(-250)).toBe(ok);
   return r.stdout.trim();
 };
 report.status="blocked";run("prepare",false);
 report.status="complete";
 const cells=JSON.parse(run("prepare")).requests[0].appendCells.rows[0].values;
 const row=cells.map((c:{userEnteredValue:object})=>Object.values(c.userEnteredValue)[0]);
 staging.push(row);
 run("prepare",false);
 const signal=run("preview");
 expect(signal.replace(" preview "," daily ")).toBe(run("daily"));
 expect(signal).not.toContain(lead.issuer);
 row[8]="changed";run("daily",false);
 staging.pop();report.leads.length=0;
 expect(JSON.parse(run("prepare")).action).toBe("none");
},15000);
