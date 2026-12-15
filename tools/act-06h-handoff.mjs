// Node 24. Offline only. No tokens or direct registry writes.
import {readFileSync} from "node:fs";
import {handoff,dailySignal} from "../src/lib/discovery-handoff.ts";

const {lead,staging,release}=JSON.parse(readFileSync(0,"utf8"));
const [header,...records]=staging;
const columns=["Schema version","Staging row ID","Discovery run ID","Request ID","Payload digest","Submitted at","Kind","Payload JSON","Source evidence","Run manifest JSON","Staged at","Ack status","Acknowledged at","Quarantine reason"];
if(JSON.stringify(header)!==JSON.stringify(columns))throw Error("Wrong staging header");
if(!/^[a-f0-9]{40}$/.test(release))throw Error("Unpinned release");
const {row}=handoff(lead,Date.now(),true);
if(process.argv[2]==="prepare"){
 if(records.some(r=>r[11]!=="ACKED"||r[1]===row[1]||r[2]===row[2]||r[3]===row[3]))throw Error("Unresolved or duplicate staging");
 const values=row.map(v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:{stringValue:v}}));
 console.log(JSON.stringify({requests:[{appendCells:{sheetId:0,rows:[{values}],fields:"userEnteredValue"}}]}));
}else if(["preview","daily"].includes(process.argv[2])){
 console.log(dailySignal(lead,records,release,process.argv[2]));
}else throw Error("Use prepare, preview or daily");
