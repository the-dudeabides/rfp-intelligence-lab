// Node 24. Offline only. No tokens or direct registry writes.
import {readFileSync} from "node:fs";
import {handoff,dailySignal} from "../src/lib/discovery-handoff.ts";

import {planInsert} from "../src/lib/ingestion-planner.ts";
const {report,staging,release,registry,id}=JSON.parse(readFileSync(0,"utf8"));
if(report.schema!=="rfph1"||report.status!=="complete"||!Array.isArray(report.holds)||!Array.isArray(report.leads))
 throw Error("Hold incomplete discovery");
const norm=v=>String(v).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g,"");
const canonical=u=>{
 const url=new URL(u);
 url.hash="";
 for(const k of [...url.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(k))url.searchParams.delete(k);
 url.searchParams.sort();
 return url.href.replace(/\/$/,"");
};
for(const field of ["id","issuer","source"]){
 const keys=report.leads.map(t=>field==="source"?canonical(t[field]):norm(t[field]));
 if(new Set(keys).size!==keys.length)throw Error("Conflicting discovery identities");
}
const [header,...records]=staging;
const columns=["Schema version","Staging row ID","Discovery run ID","Request ID","Payload digest","Submitted at","Kind","Payload JSON","Source evidence","Run manifest JSON","Staged at","Ack status","Acknowledged at","Quarantine reason"];
if(JSON.stringify(header)!==JSON.stringify(columns))throw Error("Wrong staging header");
if(!/^[a-f0-9]{40}$/.test(release))throw Error("Unpinned release");
if(!report.leads.length){
 if(records.some(r=>r[11]!=="ACKED"))throw Error("Pending staging requires reconciliation");
 console.log(JSON.stringify({action:"none",holds:report.holds.length}));
 process.exit(0);
}
const lead=report.leads.find(t=>t.id===id);
if(!lead)throw Error("Single explicit lead required");
const {row}=handoff(lead,Date.now(),true);
const bundle=JSON.parse(row[7]).bundle;
const distinct=lead.researchOnly===true&&lead.distinctSolicitation===true&&lead.issuerVerified===true;
const distinctFrom=r=>distinct&&norm(r[1])===norm(lead.issuer)&&norm(r[2])!==norm(lead.scope);
const sameSource=u=>typeof u==="string"&&u.startsWith("https://")&&canonical(u)===canonical(lead.source);
if(planInsert(registry,bundle).status!=="INSERT"||
 registry.opportunities.slice(1).some(r=>norm(r[0])===norm(lead.id)||((norm(r[1])===norm(lead.issuer)||sameSource(r[9]))&&!distinctFrom(r)))||
 registry.evidence.slice(1).some(r=>sameSource(r[1])&&!registry.opportunities.slice(1).some(o=>o[0]===r[0]&&distinctFrom(o))))
 throw Error("Registry baseline or identity requires review");
if(process.argv[2]==="prepare"){
 if(records.some(r=>r[11]!=="ACKED"||r[1]===row[1]||r[2]===row[2]||r[3]===row[3]))throw Error("Unresolved or duplicate staging");
 const values=row.map(v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:{stringValue:v}}));
 console.log(JSON.stringify({requests:[{appendCells:{sheetId:0,rows:[{values}],fields:"userEnteredValue"}}]}));
}else if(["preview","daily"].includes(process.argv[2])){
 console.log(dailySignal(lead,records,release,process.argv[2]));
}else throw Error("Use prepare, preview or daily");
