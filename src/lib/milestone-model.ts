import { deadlineKind, deadlinePassed, safeUrl } from "./registry-model";
export const milestoneTypes=["initial submission","invited proposal","questions","clarifications","intent","mandatory conference","optional conference","NDA","amendment","award","commencement"] as const;
export type MilestoneType=(typeof milestoneTypes)[number];
export type Milestone={opportunityId:string;milestoneId:string;type:MilestoneType;raw:string;timezone:string|null;verifiedUtc:string|null;mandatory:boolean|null;controlling:boolean;evidenceUrl:string;verifiedAt:string;amendmentId:string|null;status:"recorded"|"superseded"|"unverified"};
const instant=(s:string)=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));
function consistentInstant(m:Milestone){
 if(!m.verifiedUtc||!m.timezone||!instant(m.verifiedUtc))return false;
 const raw=/^(\\d{4}-\\d{2}-\\d{2}) (\\d{2}):(\\d{2}) (ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT|AKT|AKST|AKDT|HST)(?:\\s|$)/.exec(m.raw);if(!raw)return false;
 const zones:Record<string,string>={ET:"America/New_York",EST:"America/New_York",EDT:"America/New_York",CT:"America/Chicago",CST:"America/Chicago",CDT:"America/Chicago",MT:"America/Denver",MST:"America/Denver",MDT:"America/Denver",PT:"America/Los_Angeles",PST:"America/Los_Angeles",PDT:"America/Los_Angeles",AKT:"America/Anchorage",AKST:"America/Anchorage",AKDT:"America/Anchorage",HST:"Pacific/Honolulu"};
 const offsets:Record<string,number>={EST:5,EDT:4,CST:6,CDT:5,MST:7,MDT:6,PST:8,PDT:7,AKST:9,AKDT:8,HST:10};const z=raw[4]??"";if(zones[z]!==m.timezone)return false;
 const at=new Date(m.verifiedUtc);if(at.getUTCSeconds()||at.getUTCMilliseconds())return false;
 const fixed=offsets[z];if(fixed!==undefined)return at.getTime()===Date.parse(raw[1]+"T"+raw[2]+":"+raw[3]+":00Z")+fixed*3600000;
 try{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:m.timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(at);const get=(t:string)=>parts.find(p=>p.type===t)?.value;const local=get("year")+"-"+get("month")+"-"+get("day")+" "+get("hour")+":"+get("minute");return local===raw[1]+" "+raw[2]+":"+raw[3];}catch{return false;}
}
export function validateMilestones(rows:Milestone[],ids:Set<string>):string[]{
 const errors:string[]=[],seen=new Set<string>(),controlling=new Set<string>();
 for(const m of rows){
  const key=JSON.stringify([m.opportunityId,m.milestoneId]);
  if(!ids.has(m.opportunityId)||!m.milestoneId.trim()||seen.has(key))errors.push("Invalid milestone identity");seen.add(key);
  if(!milestoneTypes.includes(m.type)||!["recorded","superseded","unverified"].includes(m.status)||!m.raw.trim()||!safeUrl(m.evidenceUrl)||!instant(m.verifiedAt))errors.push("Invalid milestone evidence");
  if(m.verifiedUtc!==null&&(!consistentInstant(m)||deadlineKind(m.raw)!=="Fixed"))errors.push("Invalid normalized deadline");
  if(m.controlling){if(m.type!=="initial submission"||m.status!=="recorded"||deadlineKind(m.raw)==="Unknown"||controlling.has(m.opportunityId))errors.push("Invalid controlling milestone");controlling.add(m.opportunityId);}
 }
 return errors;
}
export function controllingDeadlinePassed(m:Milestone,now:Date){
 if(!m.controlling||m.type!=="initial submission"||m.status!=="recorded")return false;
 if(m.verifiedUtc!==null)return consistentInstant(m)&&now.getTime()>=Date.parse(m.verifiedUtc);
 return deadlinePassed(m.raw,now);
}
