import { createHash } from "node:crypto";
import { deadlineInstant, deadlineParts } from "./deadline.ts";

export type VerifiedLead = {
 id:string; issuer:string; scope:string; source:string; deadline:string;
 usd:number|""; basis:string; caveats:string; evidence:string; qualification:string;
 /** Explicit research admission, never a qualified bid. */
 researchOnly?:true; distinctSolicitation?:true;
 issuerVerified:boolean; amendmentsChecked:boolean; inScope:boolean; verifiedAt:string
};
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const insist=(ok:unknown)=>{if(!ok)throw Error("Discovery handoff rejected")};

// One immutable issuer review. Never infer verification from a scheduled run's prose.
export function handoff(lead:VerifiedLead,now=Date.now(),daily=false){
 const {id,issuer,scope,source,deadline,usd,basis,caveats,evidence,qualification,verifiedAt}=lead;
 const stamp=Date.parse(verifiedAt),cutoff=deadlineInstant(deadline);
 const research=lead.researchOnly===true;
 insist((lead.researchOnly===undefined||research)&&(lead.distinctSolicitation===undefined||(research&&lead.distinctSolicitation===true)));
 insist(lead.inScope===true&&typeof lead.issuerVerified==="boolean"&&typeof lead.amendmentsChecked==="boolean");
 insist(research||lead.issuerVerified===true&&lead.amendmentsChecked===true);
 insist(Number.isFinite(stamp)&&new Date(stamp).toISOString()===verifiedAt&&stamp<=now&&now-stamp<86400000);
 // A missing or date-only cutoff remains unknown. Do not synthesize a time or zone.
 // Use the calendar date only to exclude evidently expired date-only leads.
 if(cutoff!==null)insist(cutoff>now+300000&&lead.issuerVerified===true);
 else{
   const parts=deadlineParts(deadline);
   insist(research&&(parts!==null?parts.tail===""&&parts.date>=Date.parse(new Date(now).toISOString().slice(0,10)+"T00:00:00Z"):/^(unknown|rolling)$/i.test(deadline.trim())));
 }
 insist([id,issuer,scope,source,deadline,basis,caveats,evidence,qualification].every(x=>typeof x==="string"&&x.trim()&&!/^[=+@-]/.test(x.trim())));
 const url=new URL(source);
 insist(url.protocol==="https:"&&!url.username&&!url.password&&/^RFP-[A-Za-z0-9_-]{1,84}$/.test(id));
 if(usd==="")insist(research&&/^(unknown|not published|not stated|not specified|unverified)\b/i.test(basis));
 else insist(typeof usd==="number"&&Number.isFinite(usd)&&usd>0&&lead.issuerVerified===true&&/^(ceiling|fixed|range) USD\b/i.test(basis));
 const key=daily?hash(id.toLowerCase()).slice(0,32):id.slice(4).toLowerCase(),requestId=(daily?"req-daily-":"req-insert-")+key;
 if(daily)insist(now-stamp<3600000&&url.port===""&&!url.hash&&
   !url.searchParams.has("token")&&!url.searchParams.has("key")&&!url.searchParams.has("access_token"));
 const run="RFP-RUN-"+verifiedAt.slice(0,10).replaceAll("-","")+"-"+key;
 const profile="LAB-US-01 v0.2";
 const bundle={
   opportunity:[id,issuer,scope,"RFP",deadline,usd,basis,"Research",caveats,source,1],
   qualification:[id,profile,"UNKNOWN",0,100,0,"RESEARCH",qualification],
   evidence:[id,source,run,evidence],
   activity:[id,1,research?"Research-only discovery; qualification pending":daily?"Issuer review for daily discovery":"Issuer review for supervised discovery",run],
   run:[run,verifiedAt.slice(0,10),profile,1,research?"One research discovery. No delivery.":"One verified discovery. No delivery."]
 };
 const payload={schemaVersion:1,discoveryRunId:run,requestId,submittedAt:verifiedAt,kind:"insert",bundle};
 const manifest={discoveryRunId:run,expectedSubmissionCount:1,manifestRequestIds:[requestId],submissionComplete:true,
   zeroEligibleDeclared:false,submissionCompletedAt:verifiedAt,updatedAt:verifiedAt,notes:"Review only",
   verifiedAt,deadlineUtc:cutoff===null?null:new Date(cutoff).toISOString(),deadlineRaw:deadline,issuerVerified:lead.issuerVerified,amendmentsChecked:lead.amendmentsChecked,inScope:true,
   ...(research?{researchOnly:true,...(lead.distinctSolicitation===true?{distinctSolicitation:true}:{})}:{})};
 const row=[1,"stage-"+key,run,requestId,JSON.stringify([run,requestId,"insert",bundle]),verifiedAt,
   "insert",JSON.stringify(payload),source,JSON.stringify(manifest),verifiedAt,"PENDING"];
 return {row,requestId,rowHash:hash(JSON.stringify(row))};
}

// Compare the independently read UNFORMATTED_VALUE data rows with the original review.
export function dispatchInputs(lead:VerifiedLead,records:unknown[][],now=Date.now(),daily=false){
 const {row,requestId,rowHash}=handoff(lead,now,daily);
 const pending=records.filter(r=>r[11]!=="ACKED");
 insist(pending.length===1&&JSON.stringify(pending[0])===JSON.stringify(row));
 for(const i of [1,2,3])insist(new Set(records.map(r=>r[i])).size===records.length);
 return {requestId,rowHash,mode:"preview" as const};
}

// Reconstruct the exact typed packet from an untrusted staging row. No writes or fetches.
export function dailyPacket(row:unknown[],now:number){
 try{
   const p=JSON.parse(String(row[7])),m=JSON.parse(String(row[9]));
   const {opportunity:o,evidence:e,qualification:q}=p.bundle;
   const candidate:VerifiedLead={id:o[0],issuer:o[1],scope:o[2],source:o[9],deadline:o[4],usd:o[5],basis:o[6],
     caveats:o[8],evidence:e[3],qualification:q[7],verifiedAt:m.verifiedAt,issuerVerified:m.issuerVerified,
     amendmentsChecked:m.amendmentsChecked,inScope:m.inScope,
     ...(m.researchOnly!==undefined?{researchOnly:m.researchOnly}:{}),...(m.distinctSolicitation!==undefined?{distinctSolicitation:m.distinctSolicitation}:{})};
   return JSON.stringify(row)===JSON.stringify(handoff(candidate,now,true).row);
 }catch{return false}
}

export function dailySignal(lead:VerifiedLead,records:unknown[][],release:string,mode:"preview"|"daily",now=Date.now()){
 insist(/^[a-f0-9]{40}$/.test(release)&&["preview","daily"].includes(mode));
 const {requestId,rowHash}=dispatchInputs(lead,records,now,true);
 return "rfph1 "+mode+" "+release+" "+requestId+" "+rowHash;
}
