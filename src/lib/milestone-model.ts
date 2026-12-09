import { deadlineKind, deadlinePassed, safeUrl } from "./registry-model";
export const milestoneTypes=["initial submission","invited proposal","questions","clarifications","intent","mandatory conference","optional conference","NDA","amendment","award","commencement"] as const;
export type MilestoneType=(typeof milestoneTypes)[number];
export type Milestone={opportunityId:string;milestoneId:string;type:MilestoneType;raw:string;timezone:string|null;verifiedUtc:string|null;mandatory:boolean|null;controlling:boolean;evidenceUrl:string;verifiedAt:string;amendmentId:string|null;status:"recorded"|"superseded"|"unverified"};
const instant=(s:string)=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));
export function validateMilestones(rows:Milestone[],ids:Set<string>):string[]{
 const errors:string[]=[],seen=new Set<string>(),controlling=new Set<string>();
 for(const m of rows){
  const key=JSON.stringify([m.opportunityId,m.milestoneId]);
  if(!ids.has(m.opportunityId)||!m.milestoneId.trim()||seen.has(key))errors.push("Invalid milestone identity");seen.add(key);
  if(!milestoneTypes.includes(m.type)||!["recorded","superseded","unverified"].includes(m.status)||!m.raw.trim()||!safeUrl(m.evidenceUrl)||!instant(m.verifiedAt))errors.push("Invalid milestone evidence");
  if(m.verifiedUtc!==null&&(!instant(m.verifiedUtc)||!m.timezone||deadlineKind(m.raw)!=="Fixed"))errors.push("Invalid normalized deadline");
  if(m.controlling){if(m.type!=="initial submission"||m.status!=="recorded"||deadlineKind(m.raw)==="Unknown"||controlling.has(m.opportunityId))errors.push("Invalid controlling milestone");controlling.add(m.opportunityId);}
 }
 return errors;
}
export function controllingDeadlinePassed(m:Milestone,now:Date){
 if(!m.controlling||m.type!=="initial submission"||m.status!=="recorded")return false;
 if(m.verifiedUtc!==null&&instant(m.verifiedUtc))return now.getTime()>=Date.parse(m.verifiedUtc);
 return deadlinePassed(m.raw,now);
}
