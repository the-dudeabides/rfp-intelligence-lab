import { createHash } from "node:crypto";
import { deadlineInstant } from "./deadline.ts";

export type VerifiedLead = {
 id:string; issuer:string; scope:string; source:string; deadline:string;
 usd:number; basis:string; caveats:string; evidence:string; qualification:string;
 issuerVerified:boolean; amendmentsChecked:boolean; inScope:boolean; verifiedAt:string
};
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const insist=(ok:unknown)=>{if(!ok)throw Error("Discovery handoff rejected")};

// One immutable issuer review. Never infer verification from a scheduled run's prose.
export function handoff(lead:VerifiedLead,now=Date.now()){
 const {id,issuer,scope,source,deadline,usd,basis,caveats,evidence,qualification,verifiedAt}=lead;
 const stamp=Date.parse(verifiedAt),cutoff=deadlineInstant(deadline);
 insist(lead.issuerVerified===true&&lead.amendmentsChecked===true&&lead.inScope===true);
 insist(Number.isFinite(stamp)&&new Date(stamp).toISOString()===verifiedAt&&stamp<=now&&now-stamp<86400000&&cutoff!==null&&cutoff>now+300000);
 insist([id,issuer,scope,source,deadline,basis,caveats,evidence,qualification].every(x=>typeof x==="string"&&x.trim()&&!/^[=+@-]/.test(x.trim())));
 const url=new URL(source);
 insist(url.protocol==="https:"&&!url.username&&!url.password&&/^RFP-[A-Za-z0-9_-]{1,84}$/.test(id));
 insist(Number.isFinite(usd)&&usd>0&&/^(ceiling|fixed|range) USD\b/i.test(basis));
 const key=id.slice(4).toLowerCase(),requestId="req-insert-"+key;
 const run="RFP-RUN-"+verifiedAt.slice(0,10).replaceAll("-","")+"-"+key;
 const profile="LAB-US-01 v0.2";
 const bundle={
   opportunity:[id,issuer,scope,"RFP",deadline,usd,basis,"Research",caveats,source,1],
   qualification:[id,profile,"UNKNOWN",0,100,0,"RESEARCH",qualification],
   evidence:[id,source,run,evidence],
   activity:[id,1,"Issuer review for supervised discovery",run],
   run:[run,verifiedAt.slice(0,10),profile,1,"One verified discovery. No delivery."]
 };
 const payload={schemaVersion:1,discoveryRunId:run,requestId,submittedAt:verifiedAt,kind:"insert",bundle};
 const manifest={discoveryRunId:run,expectedSubmissionCount:1,manifestRequestIds:[requestId],submissionComplete:true,
   zeroEligibleDeclared:false,submissionCompletedAt:verifiedAt,updatedAt:verifiedAt,notes:"Review only",
   verifiedAt,deadlineUtc:new Date(cutoff!).toISOString(),deadlineRaw:deadline,issuerVerified:true,amendmentsChecked:true,inScope:true};
 const row=[1,"stage-"+key,run,requestId,JSON.stringify([run,requestId,"insert",bundle]),verifiedAt,
   "insert",JSON.stringify(payload),source,JSON.stringify(manifest),verifiedAt,"PENDING"];
 return {row,requestId,rowHash:hash(JSON.stringify(row))};
}

// Compare the independently read UNFORMATTED_VALUE data rows with the original review.
export function dispatchInputs(lead:VerifiedLead,records:unknown[][],now=Date.now()){
 const {row,requestId,rowHash}=handoff(lead,now);
 const pending=records.filter(r=>r[11]!=="ACKED");
 insist(pending.length===1&&JSON.stringify(pending[0])===JSON.stringify(row));
 for(const i of [1,2,3])insist(new Set(records.map(r=>r[i])).size===records.length);
 return {requestId,rowHash,mode:"preview" as const};
}
