import { decisionLink, decisionEmailHtml, decisionEmailText, projectTimeframe } from "./opportunity-decision-controls";
import { INTERNATIONAL_LABEL, isInternationalEngagement } from "./european-engagement";
import { budgetDisplay, displayReviewDeadline, reviewStaffing, scopeDetail, scopeDetailNotice, sourceBudgetDisplay } from "./opportunity-review";
import { qualificationRank, safeUrl, type Opportunity, type Registry } from "./registry-model";
import { deadlineParts, deadlineInstant } from "./deadline";
import { budgetFacts } from "./budget-facts";
import { VIEW_RFP_LABEL } from "./rfp-link-label";
import { enrichOpportunityScope } from "./scope-enrichment-catalog";

// HPH Design 1.0.0 (src/hph.css). One bounded, explicitly left-anchored
// email frame avoids Gmail's wide-screen nested-centering/float regression.
// The ivory canvas is limited to the message column, never the viewport.
export const HPH_EMAIL_ORIGIN = "https://rfp-intelligence-lab.vercel.app";
export const escapeHtml = (v:string) => v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const font="Lato,Helvetica Neue,Arial,sans-serif";
const ink="#141414", muted="#575757", gold="#ccb00d", canvas="#f7f5ee", surface="#ffffff", line="#d9d6cc";
const buttonStyle="display:block;padding:12px 8px;text-align:center;font-size:14px;line-height:1.35;font-weight:700;border:1px solid #141414;border-radius:4px;text-decoration:none;";
const button=(url:string,label:string,primary=false)=>'<a href="'+escapeHtml(url)+'" style="'+buttonStyle+(primary?'background:#141414;color:#ffffff;':'background:#ffffff;color:#141414;')+'">'+escapeHtml(label)+'</a>';
const tag='<span style="display:inline-block;padding:3px 8px;border-radius:12px;border:1px solid #a8750b;background:#fef3c7;color:#78350f;font-size:12px;font-weight:700;vertical-align:middle">International</span>';
const p=(s:string)=>'<p style="margin:0 0 10px;font-size:14px;line-height:1.5">'+s+'</p>';
const field=(name:string,value:string)=>p('<strong>'+escapeHtml(name)+':</strong> '+escapeHtml(value));
export function hphEmailFrame(origin:string,title:string,subtitle:string,content:string,compact=false){
 const logo=origin+"/brand/hph-gear-180.png";
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+'</title></head><body style="margin:0;padding:0;background:#ffffff;color:'+ink+';font-family:'+font+'">'+
  '<div dir="ltr" style="width:100%;max-width:664px;margin:0;padding:0;text-align:left;float:none">'+
  '<!--[if mso]><table role="presentation" align="left" width="664" cellpadding="0" cellspacing="0"><tr><td align="left"><![endif]-->'+
  '<table role="presentation" align="left" width="100%" cellpadding="0" cellspacing="0" bgcolor="'+canvas+'" style="width:100%;max-width:664px;margin:0;text-align:left;float:none;background:'+canvas+';border-collapse:collapse;table-layout:fixed"><tr><td align="left" style="padding:16px 12px;text-align:left;overflow-wrap:break-word;word-break:break-word">'+
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:0;text-align:left;float:none;font-family:'+font+';color:'+ink+';border-collapse:collapse;table-layout:fixed">'+
  '<tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid '+line+';border-bottom:3px solid '+gold+';padding:16px">'+
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="64" valign="middle" style="padding-right:14px"><img src="'+escapeHtml(logo)+'" width="54" height="54" alt="Helping People Help" style="display:block;border:0;width:54px;height:54px"></td>'+
  '<td valign="middle">'+(compact?"":'<p style="margin:0 0 4px;color:'+muted+';font-size:12px;font-weight:700">Helping People Help | RFP Intelligence Lab</p>')+'<h1 style="margin:0;color:'+ink+';font-size:23px;font-weight:900;line-height:1.2">'+escapeHtml(title)+'</h1>'+
  (subtitle?'<p style="margin:6px 0 0;font-size:13px;color:'+muted+'">'+escapeHtml(subtitle)+'</p>':'')+'</td></tr></table></td></tr>'+
  '<tr><td style="padding:14px 0 0">'+content+'</td></tr></table>'+
  '</td></tr></table><!--[if mso]></td></tr></table><![endif]--></div></body></html>';
}
export function hphEmailCard(content:string){
 return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;background:'+surface+';border-collapse:separate;border:1px solid '+line+';border-top:3px solid '+gold+';border-radius:4px;margin:0 0 16px"><tr><td style="padding:18px;text-align:left;font-family:'+font+';color:'+ink+';font-size:14px;line-height:1.5">'+content+'</td></tr></table>';
}
export function hphLabNav(origin:string,source:string|null,id?:string){
 const open= id?decisionLink(origin,id,"explore"):origin;
 const sourceButton=source?button(source,VIEW_RFP_LABEL,true):"";
 return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:14px 0 0;border-collapse:collapse"><tr>'+
  (sourceButton?'<td width="50%" valign="middle" style="padding:4px 4px 4px 0">'+sourceButton+'</td>':'')+
  '<td width="'+(sourceButton?'50%':'100%')+'" valign="middle" style="padding:4px 0 4px '+(sourceButton?'4px':'0')+'">'+button(open,id?"Open opportunity in Lab":"Open RFP Lab",!sourceButton)+'</td></tr></table>';
}
export function hphLabNavText(origin:string,source:string|null,id?:string){
 return [source?VIEW_RFP_LABEL+": "+source:"",(id?"Open opportunity in Lab: "+decisionLink(origin,id,"explore"):"Open RFP Lab: "+origin)].filter(Boolean).join("\n");
}
export function internationalEmailBadge(o:Opportunity){ return isInternationalEngagement(o)?tag:""; }
export function opportunityEmailDetails(data:Registry,o:Opportunity,workingBudget=false){
 // Use the same recommendation, scope summary and evidence-backed timeline
 // as the Lab. Never inflate a short scope to unsupported deliverables.
 const detail=scopeDetail(enrichOpportunityScope(o));
 const plan=reviewStaffing(o,data.activity??[]);
 const count=Math.max(0,plan.roles.length-1);
 const roleSummary="Darian as principal + "+count+" delivery "+(count===1?"role":"roles");
 const roles=plan.roles.map(r=>r.label+": "+r.duties);
 const qualifications=[plan.eligibilityWarning?"Confirm eligibility: the notice may restrict staffing to an individual consultant.":""].filter(Boolean);
 const budget=workingBudget?budgetDisplay(o,data.activity??[]):sourceBudgetDisplay(o);
 const fields:[string,string][]=[["Deadline",displayReviewDeadline(o.deadline)],["Budget",budget],["Engagement timeline",projectTimeframe(o,data)]];
 const overview=detail.overview;
 const bullets=detail.components;
 const descriptionWarning=scopeDetailNotice(detail);
 const ul=(items:string[])=>items.length?'<ul style="margin:6px 0 12px;padding-left:20px;line-height:1.5">'+items.map(v=>'<li style="margin-bottom:5px">'+escapeHtml(v)+'</li>').join("")+'</ul>':"";
 const html=fields.map(([k,v])=>field(k,v)).join("")+
  '<h3 style="font-size:15px;margin:16px 0 6px;color:'+ink+'">Suggested roles and responsibilities</h3>'+p(escapeHtml(roleSummary))+ul(roles)+
  (qualifications.length?p(escapeHtml(qualifications.join(" "))):"")+
  '<h3 style="font-size:15px;margin:16px 0 6px;color:'+ink+'">Extended description</h3>'+p(escapeHtml(overview))+ul(bullets)+
  (descriptionWarning?p(escapeHtml(descriptionWarning)):"");
 const text=[...fields.map(([k,v])=>k+": "+v),"Suggested roles and responsibilities",roleSummary,...roles.map(v=>"• "+v),...qualifications,"Extended description",overview,...bullets.map(v=>"• "+v),descriptionWarning].filter(Boolean).join("\n");
 return {html,text};
}
// Display the existing LAB-US-01 v0.2 qualification conservatively; never
// infer fit from the opportunity's Research state, issuer, scope or registration.
// The lower evidence-backed bound controls the category; incomplete/conflicting
// qualification is explicitly unverified. This does not change scoring or order.
export function digestStrategicFit(data:Registry,id:string){
 const q=qualificationRank(data,id);
 if(!q)return "Requires Verification";
 const gate=q.gate.trim().toUpperCase(),tier=q.tier.trim().toUpperCase();
 if(gate==="FAIL")return "Does Not Meet Criteria";
 if(gate!=="PASS"||q.coverage<80)return "Requires Verification";
 const band=(score:number)=>score>=70?"High Fit":score>=50?"Moderate Fit":"Low Fit";
 const expected=q.lower>=85?"PRIORITY":q.lower>=70?"STRONG":q.lower>=50?"RESEARCH":"LOW PRIORITY";
 if(tier!==expected)return "Requires Verification";
 return band(q.lower)+(band(q.lower)!==band(q.upper)?" (provisional)":"");
}
export function registeredEmailCard(origin:string,data:Registry,o:Opportunity,title?:string,caveat?:string){
 const recorded=safeUrl(o.url);
 const source=recorded?.startsWith("https:")?recorded:null;
 const badge=internationalEmailBadge(o);
 const fit=digestStrategicFit(data,o.id);
 const details=opportunityEmailDetails(data,o);
 const head='<h2 style="font-size:20px;line-height:1.25;margin:0 0 5px">'+escapeHtml(o.issuer)+'</h2>'+
  (title?p('<strong>'+escapeHtml(title)+'</strong>'):"")+(badge?p(badge):"")+p('<span style="color:#575757;font-size:12px;font-weight:700">'+escapeHtml(fit)+'</span>');
 const info=caveat||"Recorded solicitation information; check the source for current terms and eligibility.";
 const html=hphEmailCard(head+decisionEmailHtml(origin,o.id,undefined,true)+details.html+p('<span style="color:'+muted+'">'+escapeHtml(info)+'</span>')+hphLabNav(origin,source,o.id));
 const text=[o.issuer,title,badge?INTERNATIONAL_LABEL:"",fit,decisionEmailText(origin,o.id,undefined,true),details.text,info,hphLabNavText(origin,source,o.id)].filter(Boolean).join("\n\n");
 return {html,text};
}
export type HeldEmailCandidate={issuer:string;title:string;deadline:string;budget:string;timeline:string;description:string;caveat:string;source:string;international?:boolean;status?:string};
// Legacy caller compatibility: hold metadata is never rendered or linked.
export type IndependentDigestInput = {
 date:string; summary:string; data:Registry|null;
 newRecords:{id:string;title?:string;caveat?:string}[];
 earlierRecords:{id:string;title?:string;caveat?:string}[];
 holds:HeldEmailCandidate[]; test?:boolean;
};
// Order only the verified new registrations supplied by the runner. No inclusion,
// eligibility or disposition changes. Unknown terms remain unknown.
type DigestRecord = IndependentDigestInput["newRecords"][number];
type RankedRecord = {record:DigestRecord; opportunity:Opportunity; bucket:number; fit:number; day:number; instant:number|null; amount:number};
export function orderDigestRecords(data:Registry|null,records:DigestRecord[],date:string):DigestRecord[]{
 const today=Date.parse(date+"T00:00:00Z");
 const ranked:RankedRecord[]=records.map(record=>{
  const matches=data?.opportunities.filter(o=>o.id===record.id&&o.version>0)??[];
  if(!data||matches.length!==1)throw Error("Canonical digest record not independently verified");
  const opportunity=matches[0]!;
  const cutoff=deadlineParts(opportunity.deadline),day=cutoff?.date??Infinity;
  const rank=qualificationRank(data,opportunity.id);
  const fit=rank?.lower??-1;
  const strong=rank?.gate.toUpperCase()==="PASS"&&(rank.coverage>=80)&&["PRIORITY","STRONG"].includes(rank.tier.toUpperCase());
  const urgent=!!cutoff&&day>=today&&day<=today+7*86400000;
  // Urgent first; fixed dates and strong documented alignment next; other
  // rolling/unknown deadlines last. Use official comparable terms only to break ties.
  const bucket=urgent?0:cutoff||strong?1:2;
  const budget=budgetFacts(opportunity);
  const amount=budget.kind==="published"?budget.amount:budget.kind==="range"?budget.low:budget.kind==="ceiling"&&!budget.qualified?budget.amount:-1;
  return {record,opportunity,bucket,fit,day,instant:deadlineInstant(opportunity.deadline),amount};
 });
 return ranked.sort((a,b)=>a.bucket-b.bucket||b.fit-a.fit||
  (a.day===b.day?0:a.day<b.day?-1:1)||
  (a.instant===b.instant?0:(a.instant??Infinity)<(b.instant??Infinity)?-1:1)||
  b.amount-a.amount||(a.opportunity.id<b.opportunity.id?-1:a.opportunity.id>b.opportunity.id?1:0)).map(v=>v.record);
}
export function renderIndependentDigest(input:IndependentDigestInput){
 const origin=HPH_EMAIL_ORIGIN;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||!Number.isFinite(Date.parse(input.date+"T00:00:00Z"))||!input.summary.trim())throw Error("Invalid digest date or status");
 const records=[...input.newRecords,...input.earlierRecords];
 if(new Set(records.map(r=>r.id)).size!==records.length)throw Error("Duplicate digest record");
 const ordered=orderDigestRecords(input.data,records,input.date);
 const sections=ordered.map(r=>registeredEmailCard(origin,input.data!,input.data!.opportunities.find(o=>o.id===r.id)!,r.title,r.caveat));
 const title="RFP Intelligence Lab · Daily digest";
 // The Lab banner is the first content after the single heading. Keep necessary
 // failure/zero status, but do not repeat test, registration or operational metadata.
 const incomplete=input.holds.length>0||(!input.test&&/\b(incomplete|partial|blocked|failed|unavailable|could not|not confirmed)\b/i.test(input.summary));
 const status=records.length===0
  ? (input.holds.length?"No newly registered opportunities are ready for review. Discovery or intake may be incomplete.":input.summary)
  : incomplete?"Discovery or intake may be incomplete.":"";
 const intro=hphEmailCard(hphLabNav(origin,null)+(status?'<div style="margin:12px 0 0">'+p(escapeHtml(status))+'</div>':""));
 return {
  subject:"RFP Intelligence Lab · "+(input.test?"Branded digest test":"Daily digest")+" · "+input.date,
  html:hphEmailFrame(origin,title,"",intro+sections.map(s=>s.html).join(""),true),
  text:[title,hphLabNavText(origin,null),status,...sections.map(s=>s.text)].filter(Boolean).join("\n\n")
 };
}
