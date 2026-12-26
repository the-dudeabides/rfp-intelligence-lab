import { decisionLink, decisionOrder, decisionEmailHtml, decisionEmailText, projectTimeframe } from "./opportunity-decision-controls";
import { INTERNATIONAL_LABEL, isInternationalEngagement } from "./european-engagement";
import { budgetDisplay, displayReviewDeadline, reviewStaffing, scopeDetail, sourceBudgetDisplay } from "./opportunity-review";
import { safeUrl, type Opportunity, type Registry } from "./registry-model";
import { VIEW_RFP_LABEL } from "./rfp-link-label";

// HPH Design 1.0.0 (src/hph.css). Inline styles and nested centered tables
// are intentional: email clients strip body/class styling and flex layouts.
export const HPH_EMAIL_ORIGIN = "https://rfp-intelligence-lab.vercel.app";
export const escapeHtml = (v:string) => v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const font="Lato,Helvetica Neue,Arial,sans-serif";
const ink="#141414", muted="#575757", gold="#ccb00d", canvas="#f7f5ee", surface="#ffffff", line="#d9d6cc";
const buttonStyle="display:block;padding:12px 8px;text-align:center;font-size:14px;line-height:1.35;font-weight:700;border:1px solid #141414;border-radius:4px;text-decoration:none;";
const button=(url:string,label:string,primary=false)=>'<a href="'+escapeHtml(url)+'" style="'+buttonStyle+(primary?'background:#141414;color:#ffffff;':'background:#ffffff;color:#141414;')+'">'+escapeHtml(label)+'</a>';
const tag='<span style="display:inline-block;padding:3px 8px;border-radius:12px;border:1px solid #a8750b;background:#fef3c7;color:#78350f;font-size:12px;font-weight:700;vertical-align:middle">International</span>';
const p=(s:string)=>'<p style="margin:0 0 10px;font-size:14px;line-height:1.5">'+s+'</p>';
const field=(name:string,value:string)=>p('<strong>'+escapeHtml(name)+':</strong> '+escapeHtml(value));
export function hphEmailFrame(origin:string,title:string,subtitle:string,content:string){
 const logo=origin+"/brand/hph-gear-180.png";
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+'</title></head><body style="margin:0;padding:0;background:'+canvas+';color:'+ink+';font-family:'+font+'">'+
  '<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" bgcolor="'+canvas+'" style="width:100%;background:'+canvas+';border-collapse:collapse"><tr><td align="center" style="padding:16px 12px">'+
  '<!--[if mso]><table role="presentation" align="center" width="640" cellpadding="0" cellspacing="0"><tr><td><![endif]-->'+
  '<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;margin:0 auto;text-align:left;font-family:'+font+';color:'+ink+';border-collapse:collapse">'+
  '<tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid '+line+';border-bottom:3px solid '+gold+';padding:16px">'+
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="64" valign="middle" style="padding-right:14px"><img src="'+escapeHtml(logo)+'" width="54" height="54" alt="Helping People Help" style="display:block;border:0;width:54px;height:54px"></td>'+
  '<td valign="middle"><p style="margin:0 0 4px;color:'+muted+';font-size:12px;font-weight:700">Helping People Help | RFP Intelligence Lab</p><h1 style="margin:0;color:'+ink+';font-size:23px;font-weight:900;line-height:1.2">'+escapeHtml(title)+'</h1>'+
  (subtitle?'<p style="margin:6px 0 0;font-size:13px;color:'+muted+'">'+escapeHtml(subtitle)+'</p>':'')+'</td></tr></table></td></tr>'+
  '<tr><td style="padding:14px 0 0">'+content+'</td></tr></table>'+
  '<!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>';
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
 const detail=o.id==="RFP-TEARFUND-BUSALICOM-BURUNDI-RESEARCH-2027"?{
  overview:"The engagement examines community ownership, durable outcomes and exit strategies in Tearfund’s integrated programming in Burundi. The research compares program models through qualitative and quantitative methods. The consulting team will manage the study design, ethics review, local data gathering and analysis. Findings will be translated into practical research outputs and validated with stakeholders.",
  components:["Study design and ethics review","Mixed-methods field research and analysis","Research report and learning briefs","Stakeholder validation and dissemination"],source:o.url
 }:scopeDetail(o);
 const plan=reviewStaffing(o,data.activity??[]);
 const count=Math.max(0,plan.roles.length-1);
 const roleSummary="Darian as principal + "+count+" delivery "+(count===1?"role":"roles");
 const roles=plan.roles.map(r=>r.label+": "+r.duties);
 const qualifications=[plan.eligibilityWarning?"Confirm eligibility: the notice may restrict staffing to an individual consultant.":""].filter(Boolean);
 const budget=workingBudget?budgetDisplay(o,data.activity??[]):sourceBudgetDisplay(o);
 const fields:[string,string][]=[["Deadline",displayReviewDeadline(o.deadline)],["Budget",budget],["Engagement timeline",projectTimeframe(o,data)]];
 const components=detail.components;
 // Existing short generic scopes are repeated neither as invented sentences
 // nor as duplicate bullet points. Curated details have distinct overview and components.
 const overview=detail.source||components.length===0?detail.overview:components[0]??detail.overview;
 const bullets=detail.source?components:components.slice(1);
 const descriptionWarning=!detail.source&&detail.overview.length<100?"Further scope detail requires source review.":"";
 const ul=(items:string[])=>items.length?'<ul style="margin:6px 0 12px;padding-left:20px;line-height:1.5">'+items.map(v=>'<li style="margin-bottom:5px">'+escapeHtml(v)+'</li>').join("")+'</ul>':"";
 const html=fields.map(([k,v])=>field(k,v)).join("")+
  '<h3 style="font-size:15px;margin:16px 0 6px;color:'+ink+'">Suggested roles and responsibilities</h3>'+p(escapeHtml(roleSummary))+ul(roles)+
  (qualifications.length?p(escapeHtml(qualifications.join(" "))):"")+
  '<h3 style="font-size:15px;margin:16px 0 6px;color:'+ink+'">Extended description</h3>'+p(escapeHtml(overview))+ul(bullets)+
  (descriptionWarning?p(escapeHtml(descriptionWarning)):"");
 const text=[...fields.map(([k,v])=>k+": "+v),"Suggested roles and responsibilities",roleSummary,...roles.map(v=>"• "+v),...qualifications,"Extended description",overview,...bullets.map(v=>"• "+v),descriptionWarning].filter(Boolean).join("\n");
 return {html,text};
}
export function registeredEmailCard(origin:string,data:Registry,o:Opportunity,title?:string,caveat?:string){
 const recorded=safeUrl(o.url);
 const source=recorded?.startsWith("https:")?recorded:null;
 const badge=internationalEmailBadge(o);
 const details=opportunityEmailDetails(data,o);
 const head='<h2 style="font-size:20px;line-height:1.25;margin:0 0 5px">'+escapeHtml(o.issuer)+'</h2>'+
  (title?p('<strong>'+escapeHtml(title)+'</strong>'):"")+(badge?p(badge):"")+p('<span style="color:#575757;font-size:12px;font-weight:700">Registered</span>');
 const info=caveat||"Recorded solicitation information; check the source for current terms and eligibility.";
 const html=hphEmailCard(head+decisionEmailHtml(origin,o.id)+details.html+p('<span style="color:'+muted+'">'+escapeHtml(info)+'</span>')+hphLabNav(origin,source,o.id));
 const text=[o.issuer,title,badge?INTERNATIONAL_LABEL:"","Registered",decisionEmailText(origin,o.id),details.text,info,hphLabNavText(origin,source,o.id)].filter(Boolean).join("\n\n");
 return {html,text};
}
export type HeldEmailCandidate={issuer:string;title:string;deadline:string;budget:string;timeline:string;description:string;caveat:string;source:string;international?:boolean;status?:string};
function unavailableControls(){
 const cells=decisionOrder.map(label=>'<td width="50%" style="padding:4px"><span style="'+buttonStyle+'background:#e4e2dc;color:#595959;border-color:#b9b6ae">'+escapeHtml(label==="Auto-Pursue"?"Auto-Pursue (not available)":label)+'</span></td>');
 return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:14px 0;border-collapse:collapse"><tr>'+cells.slice(0,2).join("")+'</tr><tr>'+cells.slice(2).join("")+'</tr></table>'+p("Decision controls are unavailable until a canonical opportunity is verified.");
}
export function heldEmailCard(origin:string,o:HeldEmailCandidate){
 const source=safeUrl(o.source);
 const https=source?.startsWith("https:")?source:null;
 const status=o.status||"Not registered · Research required";
 const fields:[string,string][]=[["Deadline",o.deadline],["Budget",o.budget],["Engagement timeline",o.timeline]];
 const html=hphEmailCard('<h2 style="font-size:20px;margin:0 0 5px">'+escapeHtml(o.issuer)+'</h2>'+p('<strong>'+escapeHtml(o.title)+'</strong>')+
  (o.international?p(tag):"")+p('<strong style="color:#804000">'+escapeHtml(status)+'</strong>')+unavailableControls()+fields.map(([k,v])=>field(k,v)).join("")+
  '<h3 style="font-size:15px;margin:16px 0 6px">Extended description</h3>'+p(escapeHtml(o.description))+p(escapeHtml(o.caveat))+hphLabNav(origin,https));
 const text=[o.issuer,o.title,o.international?INTERNATIONAL_LABEL:"",status,decisionOrder.map(x=>x+": not available").join("\n"),"Decision controls are unavailable until a canonical opportunity is verified.",...fields.map(([k,v])=>k+": "+v),"Extended description",o.description,o.caveat,hphLabNavText(origin,https)].filter(Boolean).join("\n\n");
 return {html,text};
}
export type IndependentDigestInput = {
 date:string; summary:string; data:Registry|null;
 newRecords:{id:string;title?:string;caveat?:string}[];
 earlierRecords:{id:string;title?:string;caveat?:string}[];
 holds:HeldEmailCandidate[]; test?:boolean;
};
export function renderIndependentDigest(input:IndependentDigestInput){
 const origin=HPH_EMAIL_ORIGIN;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||!Number.isFinite(Date.parse(input.date+"T00:00:00Z"))||!input.summary.trim())throw Error("Invalid digest date or status");
 const records=[...input.newRecords,...input.earlierRecords];
 if(new Set(records.map(r=>r.id)).size!==records.length)throw Error("Duplicate digest record");
 const card=(r:{id:string;title?:string;caveat?:string})=>{
  const matches=input.data?.opportunities.filter(o=>o.id===r.id&&o.version>0)??[];
  if(!input.data||matches.length!==1)throw Error("Canonical digest record not independently verified");
  return registeredEmailCard(origin,input.data,matches[0]!,r.title,r.caveat);
 };
 const displayDate=new Intl.DateTimeFormat("en-US",{timeZone:"UTC",month:"long",day:"numeric",year:"numeric"}).format(new Date(input.date+"T00:00:00Z"));
 const title="RFP Intelligence Lab · Daily digest";
 const subtitle=displayDate+" ET"+(input.test?" · Layout test (existing records)":"");
 const sections:{html:string;text:string}[]=[];
 for(const r of input.newRecords)sections.push(card(r));
 if(input.earlierRecords.length){
  sections.push({html:'<h2 style="font-size:17px;margin:12px 0;color:#141414">Newly registered from earlier discovery</h2>',text:"Newly registered from earlier discovery"});
  for(const r of input.earlierRecords)sections.push(card(r));
 }
 for(const hold of input.holds)sections.push(heldEmailCard(origin,hold));
 const intro=hphEmailCard(p(escapeHtml(input.summary))+hphLabNav(origin,null));
 return {
  subject:"RFP Intelligence Lab · "+(input.test?"Branded digest test":"Daily digest")+" · "+input.date,
  html:hphEmailFrame(origin,title,subtitle,intro+sections.map(s=>s.html).join("")),
  text:["Helping People Help | RFP Intelligence Lab",title,subtitle,input.summary,hphLabNavText(origin,null),...sections.map(s=>s.text)].join("\n\n")
 };
}
