// HPH-RFP-INT-03: read-only, deterministic assessment of canonical records.
// The LAB-US-01 v0.2 five gates and six weights remain unchanged. A sourcing
// alignment signal is NOT proof of bidder eligibility, staffing, win odds,
// or project economics. Neither raw rows nor manual dispositions are modified.
import { deadlineInstant, deadlineParts } from "./deadline";
import { daysLeft, isSolicitation, lifecycle, qualificationRank, safeUrl, type Opportunity, type Registry } from "./registry-model";
import { structuredScope } from "./scope-presentation";

export type GateStatus="PASS"|"FAIL"|"UNKNOWN";
export type Gate={name:string; status:GateStatus; evidence:string};
export type Criterion={name:string; weight:number; rating:number|null; evidence:string};
export type QualificationScore={lower:number;upper:number;coverage:number;gate:GateStatus;tier:string};
export type ServiceFit={label:"High Fit"|"Moderate Fit"|"Requires Verification";rating:number|null;matches:string[];evidence:string};
export const QUALIFICATION_PROFILE="LAB-US-01 v0.2";
export const QUALIFICATION_ENGINE="HPH-RFP-INT-03 v1";

const WEIGHTS=[["Capability",30],["Economics",20],["Eligibility readiness",15],["Competitive positioning",15],["Response feasibility",10],["Strategic value",10]] as const;
const GATE_NAMES=["Open / upcoming","Relevance","Bidder type / geography","Certifications / experience / delivery","Feasible response window"] as const;
type ServiceRule={label:string;rating:3|4|5;pattern:RegExp};
// Explicit work, not issuer name, location, budget or broad generic "strategy".
// P1/P2 and adjacent sourcing categories are taken from the approved profile
// and existing inclusive research mandate. No assumption of available staff.
const serviceRules:ServiceRule[]=[
 {label:"AI strategy / delivery",rating:5,pattern:/\b(?:responsible AI|AI (?:strategy|governance|readiness|assessment|maturity|implementation|data operations|workforce navigator|executive in residence|for independence|detection|tools|services|adoption)|AI[- ](?:enabled|assisted)|artificial intelligence (?:strategy|governance|implementation|services)|machine learning (?:model|services))\b/i},
 {label:"Data governance / intelligence",rating:5,pattern:/data (?:governance|catalog|architecture|integration|management|analytics|platform|infrastructure|intelligence|tool|migration|visualization)|information management|\bCRM\b|\bSalesforce\b|\bHubSpot\b/i},
 {label:"Digital transformation / technology advisory",rating:5,pattern:/digital transformation|platform transformation|technology (?:assessment|roadmap|consulting|services)|\bIT (?:assessment|architecture|professional|infrastructure|consulting)|technical discovery|procurement transformation|\bautomation\b|nonprofit technology|digital monitoring platform/i},
 {label:"Strategic / operational planning",rating:5,pattern:/strategic (?:and operational |and business )?planning|strategic plan|strategic agenda|organizational strateg|operational planning|business plan|strategy development|strategic leadership|goal.setting|(?:national|municipal) (?:health |strategic )?plan|action plan and roadmap/i},
 {label:"Organizational development / capacity building",rating:4,pattern:/organizational (?:development|renewal|capacity|governance)|capacity[- ]building|capacity assessment|operating model|distributed network advisory|competency development|succession framework|change management|staff training/i},
 {label:"Healthcare technology / systems integration",rating:4,pattern:/healthcare technology|health information system|systems? integration|system migration|information and knowledge portal|information management system|document management|\bSharePoint\b|\bWorkday\b/i},
 {label:"Marketing / communications / brand",rating:3,pattern:/\b(?:marketing|communications|rebranding|branding|brand development|digital media|digital content|content strategy|public relations|PR campaigns|messaging framework)\b/i},
 {label:"Website / digital engagement",rating:3,pattern:/\bwebsite\b|web (?:design|redesign|development)|digital ecosystem|digital engagement|digital experience|\bintranet\b|\bCMS\b/i},
 {label:"Research / evaluation",rating:3,pattern:/\b(?:evaluation|research|monitoring|needs assessment|impact assessment|market analysis|policy analysis|case studies|MEL|performance measurement|KPIs|data analysis)\b/i},
 {label:"Fundraising / development",rating:3,pattern:/fundrais|grant writing|grant strategy|donor development|resource development/i},
 {label:"Facilitation / community engagement",rating:3,pattern:/facilitat|stakeholder (?:engagement|consultation)|community engagement|public engagement|coalition/i},
 {label:"Advisory / specialist teaming",rating:3,pattern:/procurement (?:consulting|advisory)|governance consultancy|strategic (?:market|economic) analysis|health.{0,30}(?:standards|quality improvement)|quality improvement initiative/i}
];
function scopeText(o:Opportunity){
 const detail=structuredScope(o.scope);
 return (detail?[detail.overview,...detail.components].join("; "):o.scope).replace(/\[[^\]]*(?:EUROPE|GEOGRAPHY|INTERNATIONAL)[^\]]*\]/gi,"").trim();
}
export function serviceFit(o:Opportunity):ServiceFit{
 const scope=scopeText(o);
 const clauses=scope.split(/[;\n]+|(?<=[.!?])\s+/).filter(c=>!/^\s*(?:not|no |exclude|out of scope|not required)/i.test(c));
 const matches=serviceRules.filter(r=>clauses.some(c=>r.pattern.test(c)));
 if(!matches.length)return {label:"Requires Verification",rating:null,matches:[],evidence:"Recorded scope does not establish a specific approved service-area match."};
 const rating=Math.max(...matches.map(m=>m.rating));
 const names=matches.map(m=>m.label);
 return {label:rating>=4?"High Fit":"Moderate Fit",rating,matches:names,evidence:"Recorded scope matches approved "+(rating>=4?"P1/P2":"adjacent research")+" categories: "+names.join("; ")+". Scope alignment only; actual delivery competence and capacity unverified."};
}
const canonicalRows=(data:Registry,id:string)=>data.qualification.slice(1).filter(r=>r[0]===id&&r[1]===QUALIFICATION_PROFILE);
const sourceCheckPrefix="HPH qualification source check v1: ";
// An optional structured operator-owned source check travels in the existing
// Qualification Notes field at NEW intake; it is included in the original
// exact receipt. Only a matching registered evidence URL/run and fresh checked
// timestamp can establish this gate. Arbitrary issuer prose never sets PASS.
function sourceCheck(data:Registry,o:Opportunity,now:Date,maxAge=86400000){
 const rows=canonicalRows(data,o.id);
 if(o.version!==1||rows.length!==1)return null;
 const lines=(rows[0]?.[7]??"").split(/\r?\n/).filter(l=>l.startsWith(sourceCheckPrefix));
 if(lines.length!==1)return null;
 try{
  const v=JSON.parse(lines[0]!.slice(sourceCheckPrefix.length));
  if(!v||Object.keys(v).sort().join(",")!=="amendmentsChecked,checkedAt,issuerVerified,source"||v.issuerVerified!==true||v.amendmentsChecked!==true||typeof v.checkedAt!=="string"||typeof v.source!=="string")return null;
  const ts=Date.parse(v.checkedAt),url=safeUrl(v.source);
  if(!Number.isFinite(ts)||new Date(ts).toISOString()!==v.checkedAt||ts>now.getTime()||now.getTime()-ts>maxAge||!url||url!==safeUrl(o.url)||!url.startsWith("https:"))return null;
  const day=v.checkedAt.slice(0,10);
  const evidence=data.evidence.slice(1).filter(r=>r[0]===o.id&&safeUrl(r[1]??"")===url&&!!r[3]?.trim()&&data.runs.slice(1).some(run=>run[0]===r[2]&&run[1]===day));
  return evidence.length?{notes:rows[0]![7]??"",evidence:evidence.map(r=>r[3]!),source:url}:null;
 }catch{return null;}
}
// Optional v1 inputs from the guarded new-intake research process. Evidence
// must be independently checked, source-bound, and specifically HPH-side
// documented. A rating is not obtained by keyword matching or text from an
// issuer. Missing/invalid/duplicate inputs leave the corresponding fact unknown.
// The operator records only concise non-sensitive verified summaries with
// reference identifiers in the existing qualification note, never secret data.
// Version changes or evidence older than 30 days invalidate optional inputs.
type VerifiedInput={value:number|GateStatus;issuerEvidence:string;hphEvidence:string};
function verifiedInputs(data:Registry,o:Opportunity,now:Date){
 const check=sourceCheck(data,o,now,30*86400000);
 const accepted=new Map<string,VerifiedInput>();
 if(!check||o.version!==1)return accepted;
 const prefix="HPH qualification inputs v1: ";
 const evidencePrefix="HPH verified internal evidence v1: ";
 const lines=check.notes.split(/\r?\n/);
 const packets=lines.filter(l=>l.startsWith(prefix));
 if(packets.length!==1)return accepted;
 const internal=lines.filter(l=>l.startsWith(evidencePrefix)).map(l=>l.slice(evidencePrefix.length));
 const gateKeys=["bidder","delivery","response"];
 const ratingKeys=["capability","economics","eligibility","competition","responseRating"];
 try{
  const packet=JSON.parse(packets[0]!.slice(prefix.length));
  if(!packet||typeof packet!=="object"||Array.isArray(packet)||Object.keys(packet).some(k=>!gateKeys.includes(k)&&!ratingKeys.includes(k)))return accepted;
  for(const [key,item] of Object.entries(packet) as [string,VerifiedInput][]){
   if(!item||typeof item!=="object"||Object.keys(item).sort().join(",")!=="hphEvidence,issuerEvidence,value")continue;
   if(typeof item.issuerEvidence!=="string"||item.issuerEvidence.length<12||item.issuerEvidence.length>600||!check.evidence.some(e=>e.includes(item.issuerEvidence)))continue;
   if(typeof item.hphEvidence!=="string"||item.hphEvidence.length<18||item.hphEvidence.length>600||!/^ref: [A-Za-z0-9][A-Za-z0-9._:/-]{2,80}; /i.test(item.hphEvidence)||!internal.includes(item.hphEvidence))continue;
   const valid=gateKeys.includes(key)?item.value==="PASS"||item.value==="FAIL":typeof item.value==="number"&&Number.isInteger(item.value)&&item.value>=0&&item.value<=5;
   if(valid)accepted.set(key,item);
  }
 }catch{/* Invalid packet is unverified, not a failure. */}
 return accepted;
}
export function scoreQualification(gates:Gate[],criteria:Criterion[]):QualificationScore{
 if(gates.length!==5||gates.some((g,i)=>g.name!==GATE_NAMES[i]||!["PASS","FAIL","UNKNOWN"].includes(g.status)||!g.evidence.trim())||criteria.length!==6||criteria.some((c,i)=>c.name!==WEIGHTS[i]![0]||c.weight!==WEIGHTS[i]![1]||!c.evidence.trim()||(c.rating!==null&&(!Number.isInteger(c.rating)||c.rating<0||c.rating>5))))throw Error("Invalid qualification assessment");
 const coverage=criteria.reduce((s,c)=>s+(c.rating===null?0:c.weight),0);
 const lower=criteria.reduce((s,c)=>s+(c.rating===null?0:c.weight*c.rating/5),0);
 const gate=gates.some(g=>g.status==="FAIL")?"FAIL":gates.every(g=>g.status==="PASS")?"PASS":"UNKNOWN";
 const tier=gate==="FAIL"?"NO-BID":gate!=="PASS"||coverage<80?"RESEARCH":lower>=85?"PRIORITY":lower>=70?"STRONG":lower>=50?"RESEARCH":"LOW PRIORITY";
 return {lower,upper:lower+100-coverage,coverage,gate,tier};
}
export type QualificationAssessment={
 id:string;engine:string;applicable:boolean;reason:string;service:ServiceFit;
 gates:Gate[];criteria:Criterion[];computed:QualificationScore|null;
 recorded:ReturnType<typeof qualificationRank>;effective:ReturnType<typeof qualificationRank>;
 effectiveSource:"recorded"|"automated"|"none";label:string;
};
function recordedLabel(q:ReturnType<typeof qualificationRank>){
 if(!q)return null;
 const gate=q.gate.trim().toUpperCase(),tier=q.tier.trim().toUpperCase();
 if(gate==="FAIL")return "Does Not Meet Criteria";
 if(gate!=="PASS"||q.coverage<80)return null;
 const expected=q.lower>=85?"PRIORITY":q.lower>=70?"STRONG":q.lower>=50?"RESEARCH":"LOW PRIORITY";
 if(tier!==expected)return null;
 const band=(n:number)=>n>=70?"High Fit":n>=50?"Moderate Fit":"Low Fit";
 return band(q.lower)+(band(q.lower)!==band(q.upper)?" (provisional)":"");
}
const unknown=(name:string,evidence:string):Gate=>({name,status:"UNKNOWN",evidence});
function criterion(i:number,rating:number|null,evidence:string):Criterion{
 const [name,weight]=WEIGHTS[i]!;
 return {name,weight,rating,evidence};
}
export function assessQualification(data:Registry,o:Opportunity,now=new Date(data.retrievedAt)):QualificationAssessment{
 if(!Number.isFinite(now.getTime()))throw Error("Missing assessment date");
 const life=lifecycle(o,now),service=serviceFit(o),rows=canonicalRows(data,o.id);
 const r=rows.length===1?rows[0]:null;
 const recorded=r?(qualificationRank(data,o.id)??(r[2]?.trim().toUpperCase()==="FAIL"&&r[3]==="0"&&r[4]==="100"&&r[5]==="0"&&r[6]?.trim().toUpperCase()==="NO-BID"?{lower:0,upper:100,coverage:0,gate:"FAIL",tier:"NO-BID"}:null)):null;
 if(life==="Archive"||life==="Market intelligence"||!isSolicitation(o.type)){
  const reason=life==="Archive"?"Archived, declined, closed or past recorded deadline; not scored for active pursuit.":life==="Market intelligence"?"Market intelligence, not an active solicitation.":"Solicitation type is unresolved.";
  return {id:o.id,engine:QUALIFICATION_ENGINE,applicable:false,reason,service,gates:[],criteria:[],computed:null,recorded,effective:null,effectiveSource:"none",label:"Not applicable"};
 }
 const days=daysLeft(o.deadline,now),cutoff=deadlineInstant(o.deadline);
 // Date-only evidence permits a directional calendar-window rating for future
 // dates, never an inferred exact response time or a feasible-response PASS.
 const dateKnown=deadlineParts(o.deadline)!==null&&days!==null&&days>=0&&!/not issuer.verified|unverified date|date unverified|date not verified|conflict|disputed/i.test(o.deadline)&&(cutoff!==null||days>0);
 const windowRating=dateKnown?(days!>=10?5:days!>=5?3:days!>=2?2:1):null;
 const windowEvidence=windowRating===null?"No reliable future calendar window in the recorded deadline.":days+" recorded ET calendar day(s) until response date; "+(cutoff===null?"exact cutoff unverified; ":"")+"calendar preference only (10+ days preferred); capacity and mandatory milestones require review.";
 const open=sourceCheck(data,o,now)!==null&&cutoff!==null&&cutoff>now.getTime();
 const gates:Gate[]=[
  open?{name:GATE_NAMES[0],status:"PASS",evidence:"Fresh operator source/amendment check matches canonical issuer URL and exact future cutoff."}:unknown(GATE_NAMES[0],"Recorded lifecycle/deadline alone does not establish current issuer availability or amendment completeness."),
  service.rating!==null?{name:GATE_NAMES[1],status:"PASS",evidence:service.evidence}:unknown(GATE_NAMES[1],service.evidence),
  unknown(GATE_NAMES[2],"Bidder type, operating geography and any registration restrictions require issuer and HPH eligibility evidence."),
  unknown(GATE_NAMES[3],"Mandatory qualifications, certifications, past performance and delivery capacity are not proven by a scope match."),
  unknown(GATE_NAMES[4],windowEvidence)
 ];
 const criteria=[
  criterion(0,null,"Specific delivery credentials and available team capacity not established."),
  criterion(1,null,"Issuer budget alone does not establish HPH effort, delivery cost or margin; no budget floor is approved."),
  criterion(2,null,"Requirements and HPH eligibility readiness require explicit verification."),
  criterion(3,null,"No verified competitive position or documented advantage; do not estimate win odds."),
  criterion(4,windowRating,windowEvidence),
  criterion(5,service.rating,service.evidence)
 ];
 const inputs=verifiedInputs(data,o,now);
 const gateInput=(key:string,index:number)=>{
  const p=inputs.get(key);
  if(p)gates[index]={name:GATE_NAMES[index]!,status:p.value as GateStatus,evidence:"Issuer evidence: "+p.issuerEvidence+"; verified HPH reference: "+p.hphEvidence};
 };
 gateInput("bidder",2);gateInput("delivery",3);gateInput("response",4);
 // Do not let a PASS claim override a missing/nonfuture calendar date.
 if(gates[4]!.status==="PASS"&&!dateKnown)gates[4]=unknown(GATE_NAMES[4],windowEvidence);
 for(const [key,index] of [["capability",0],["economics",1],["eligibility",2],["competition",3],["responseRating",4]] as const){
  const p=inputs.get(key);
  if(p&&(index!==4||dateKnown))criteria[index]=criterion(index,p.value as number,"Issuer evidence: "+p.issuerEvidence+"; verified HPH reference: "+p.hphEvidence);
 }
 const computed=scoreQualification(gates,criteria);
 // Preserve any known formal/failed assessment. For partial history, prefer
 // the more-covered complete projection, never combine overlapping aggregate
 // ratings or overwrite the recorded score. The detail shows both sources.
 const useRecorded=!!recorded&&(recorded.gate.trim().toUpperCase()==="FAIL"||(computed.gate!=="FAIL"&&(recordedLabel(recorded)!==null||recorded.coverage>=computed.coverage)));
 const effective=useRecorded?recorded:computed.coverage>0||computed.gate==="FAIL"?computed:null;
 const effectiveSource=useRecorded?"recorded":effective?"automated":"none";
 const formal=recordedLabel(effective);
 const label=formal??(service.rating===null?"Requires Verification":service.label+" · Requires Verification");
 return {id:o.id,engine:QUALIFICATION_ENGINE,applicable:true,reason:"Directional, read-only assessment; no pursuit or admission decision.",service,gates,criteria,computed,recorded,effective,effectiveSource,label};
}
export function effectiveQualificationRank(data:Registry,id:string,now=new Date(data.retrievedAt)){
 const o=Array.isArray(data.opportunities)?data.opportunities.find(o=>o.id===id):undefined;
 return o&&Number.isFinite(now.getTime())?assessQualification(data,o,now).effective:null;
}
export function qualificationFitLabel(data:Registry,id:string,now=new Date(data.retrievedAt)){
 const o=Array.isArray(data.opportunities)?data.opportunities.find(o=>o.id===id):undefined;
 return o&&Number.isFinite(now.getTime())?assessQualification(data,o,now).label:"Requires Verification";
}
