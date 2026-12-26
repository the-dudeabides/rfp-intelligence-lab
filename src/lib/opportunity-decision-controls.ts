import { latestTimeframeReport, reportedTimeframeDisplay, validTimeframeReport, type TimeframeReport } from "./timeframe-report";
import { safeUrl, evidenceFor, type Opportunity, type Registry } from "./registry-model";

// Only a deliberately recorded, source-associated issuer period is displayed.
// Never derive contract length from a due date, scope, budget or fit score.
export function sourceTimeframeReport(o: Opportunity, data: Registry): TimeframeReport | null {
 const sources = new Set([safeUrl(o.url), ...evidenceFor({...data,evidence:data.evidence??[]},o.id).map(e=>e.url)].filter(Boolean));
 const candidates = [o.notes];
 for(const r of (data.activity??[]).slice(1)){
  if(r[0]!==o.id || !r[3]?.startsWith("NOTE-") || !r[2]?.startsWith("NOTE:"))continue;
  try{const note=JSON.parse(r[2].slice(5));if(typeof note.text==="string")candidates.push(note.text);}catch{/* Invalid historical note */}
 }
 let report: TimeframeReport | null=null;
 for(const candidate of candidates){
  const lines=candidate.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
   // Explicit research classification, bound to this opportunity’s recorded source.
   const structured=lines[i]?.match(/^Timeframe evidence: (.+)$/);
   if(structured){
    try{const value:unknown=JSON.parse(structured[1]!);if(validTimeframeReport(value)&&["published","estimated","not_specified","unknown"].includes(value.status)&&value.evidence.trim()&&sources.has(safeUrl(value.sourceUrl)))report=value;}catch{/* malformed source marker */}
   }
   const match=(lines[i]??"").match(/(?:^|[.!?]\s+)Period of performance: (.{1,200})$/);
   const source=(lines[i+1]??"").match(/^Period source: (\S+)$/);
   const url=source?.[1]&&safeUrl(source[1]);
   const value=match?.[1]?.trim();
   if(value&&url&&sources.has(url))report={status:"published",period:value,evidence:"Recorded issuer period; see source and canonical evidence for limitations.",sourceUrl:url};
  }
 }
 return report;
}

export function projectTimeframe(o: Opportunity, data: Registry): string {
 const report=latestTimeframeReport(data.activity??[],o.id)?.report??sourceTimeframeReport(o,data);
 return report?reportedTimeframeDisplay(report):"Research required";
}

export const decisionOrder = ["Pursue","Auto-Pursue","Decline","Archive"] as const;
export const reviewIntents = {pursue:"Pursue",shortlist:"Shortlist",decline:"Decline",archive:"Archive"} as const;
export type ReviewIntent = keyof typeof reviewIntents;
export type EmailDecisionAction = "Pursue"|"Decline"|"Archive";
export type DecisionActionLinks = Record<EmailDecisionAction,string>;
export function decisionLink(origin:string,id:string,intent:ReviewIntent|"explore"){
 return origin+"/?"+new URLSearchParams({opportunityId:id,emailAction:intent}).toString();
}
const htmlEscape=(v:string)=>v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
// Two rows retain the specified left-to-right reading order on narrow mail clients.
export function decisionEmailHtml(origin:string,id:string,links?:DecisionActionLinks,compact=false){
 const cells=decisionOrder.map(label=>{
  const style="display:block;padding:10px 12px;text-align:center;font-size:14px;font-weight:700;border-radius:4px;text-decoration:none;border:1px solid #141414;";
  return '<td width="50%" style="padding:4px">'+(label==="Auto-Pursue"?'<span style="'+style+'background:#e4e2dc;color:#595959;border-color:#b9b6ae">Auto-Pursue (not available)</span>':'<a style="'+style+(label==="Pursue"?'background:#141414;color:#ffffff':'background:#ffffff;color:#141414')+'" href="'+htmlEscape(links?.[label]??decisionLink(origin,id,label.toLowerCase() as ReviewIntent))+'">'+label+'</a>')+'</td>';
 });
 return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;width:100%;border-collapse:collapse"><tr>'+cells.slice(0,2).join("")+'</tr><tr>'+cells.slice(2).join("")+'</tr></table>'+(compact?"":'<p style="font-size:12px;color:#717171;margin:4px 0 12px">'+(links?"Click a decision to record it and open the Lab (sign-in required). Auto-Pursue is not available.":"Sign in and confirm in the Lab to record a decision. Auto-Pursue is not available.")+'</p>');
}
export function decisionEmailText(origin:string,id:string,links?:DecisionActionLinks,compact=false){
 return decisionOrder.map(label=>label==="Auto-Pursue"?"Auto-Pursue: not available":label+": "+(links?.[label]??decisionLink(origin,id,label.toLowerCase() as ReviewIntent))).join("\n")+(compact?"":"\n"+(links?"Click a decision to record it and open the Lab (sign-in required).":"Sign in and confirm in the Lab to record a decision."));
}
