import { safeUrl } from "./registry-model";

export type TimeframeReport = { status:"confirmed"|"published"|"estimated"|"not_specified"|"unknown"; period:string; evidence:string; sourceUrl:string };
const prefix="TIMEFRAME:";
export function validTimeframeReport(value:unknown):value is TimeframeReport {
 if(!value||typeof value!=="object")return false;
 const v=value as Partial<TimeframeReport>;
 return (v.status==="confirmed"||v.status==="published"||v.status==="estimated"||v.status==="not_specified"||v.status==="unknown") &&
  typeof v.period==="string"&&v.period.length<=200&&!/[\r\n]/.test(v.period) &&
  (["unknown","not_specified"].includes(v.status??"")?v.period.trim()==="":v.period.trim().length>0) &&
  typeof v.evidence==="string"&&v.evidence.length<=500 &&
  typeof v.sourceUrl==="string"&&v.sourceUrl.length<=2000&&(!v.sourceUrl.trim()||safeUrl(v.sourceUrl.trim())!==null) &&
  (v.status!=="confirmed"||Boolean(v.evidence.trim()||v.sourceUrl.trim())) &&
  (!["published","not_specified"].includes(v.status??"")||Boolean(v.evidence.trim()&&v.sourceUrl.trim()));
}
export function timeframeEvent(report:TimeframeReport){
 if(!validTimeframeReport(report))throw Error("Invalid timeframe report");
 return prefix+JSON.stringify({status:report.status,period:report.period.trim(),evidence:report.evidence.trim(),sourceUrl:report.sourceUrl.trim()});
}
export function latestTimeframeReport(activity:unknown[][],id:string):{report:TimeframeReport;run:string}|null{
 let result:{report:TimeframeReport;run:string}|null=null;
 for(const row of activity.slice(1)){
  if(row[0]!==id||typeof row[2]!=="string"||!row[2].startsWith(prefix)||typeof row[3]!=="string"||!row[3].startsWith("TIMEFRAME-"))continue;
  try{const report:unknown=JSON.parse(row[2].slice(prefix.length));if(validTimeframeReport(report))result={report,run:row[3]};}catch{/* Ignore malformed legacy events. */}
 }
 return result;
}
export function reportedTimeframeDisplay(report:TimeframeReport){
 if(report.status==="unknown")return "Research required";
 if(report.status==="not_specified")return "Not specified in RFP";
 if(report.status==="published")return report.period;
 return report.period+" ("+(report.status==="confirmed"?"confirmed by reviewer":"estimated")+")";
}
