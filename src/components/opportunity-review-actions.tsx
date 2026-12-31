import { VIEW_RFP_LABEL } from "@/lib/rfp-link-label";
import { OpportunityShare } from "@/components/opportunity-share";
import { displayReviewDeadline } from "@/lib/opportunity-review";
import { allowedDecisionActions, evidenceFor, safeUrl, type Opportunity, type Registry, type PursuitAction } from "@/lib/registry-model";

const sourceButton="inline-flex rounded-lg border border-slate-950 bg-black px-3 py-2 text-sm font-semibold !text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2";
const button="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-40";

// Prefer an explicitly associated solicitation document; a registry URL alone
// is an official-source fallback, not proof that a downloadable RFP exists.
export function OpportunitySourceLink({opportunity:o,data,className=sourceButton,compact=false}:{opportunity:Opportunity;data:Registry;className?:string;compact?:boolean}){
 if(o.id==="RFP-LAWYERING-202611-STRATEGY")return <span className="text-sm text-amber-200">Solicitation unavailable · recorded deadline passed</span>;
 const shasta=o.id==="RFP-SHASTA-27-12";
 const official=shasta?"https://procurement.opengov.com/portal/shastaca/projects/317025":safeUrl(o.url);
 const document=evidenceFor(data,o.id).find(e=>e.url&&/\b(rfp|solicitation|request for proposals|original procurement)\b/i.test(e.origin)&&/\.pdf(?:$|[?#])/i.test(e.url))?.url
   ??(official&&/\.pdf(?:$|[?#])/i.test(official)?official:null);
 const url=document??official;
 // Keep verification context available without persistent helper text on review cards.
 const verification=[url&&!document?"Direct RFP document not verified":null,shasta?"Portal and annual ceiling require issuer verification":null,o.id==="RFP-CFO-2026-DIGITALADVOCACY"?"Recorded PDF · issuer provenance unverified":null].filter(Boolean).join(" · ");
 return <div className="flex flex-col items-start gap-1">
  {url?<a className={className} href={url} target="_blank" rel="noopener noreferrer" title={compact&&verification?verification:undefined} aria-description={compact&&verification?verification:undefined}>{VIEW_RFP_LABEL}</a>:<span className="text-sm text-slate-400">RFP link unavailable</span>}
  {!compact&&url&&!document&&<span className="text-xs text-slate-400">Direct RFP document not verified</span>}
  {!compact&&shasta&&<span className="text-xs text-amber-200">Portal and annual ceiling require issuer verification</span>}
  {!compact&&o.id==="RFP-CFO-2026-DIGITALADVOCACY"&&<span className="text-xs text-amber-200">Recorded PDF · issuer provenance unverified</span>}
 </div>;
}

export function DeadlineBadge({raw}:{raw:string}){const label=displayReviewDeadline(raw);return <span className="inline-flex rounded-md bg-black px-2 py-1 text-sm font-semibold !text-white" title={label} aria-label={label}>{label.replace(" (time unverified)","")}</span>;}

// Show the canonical selection independently of temporary write availability.
export function RecordedDecision({opportunity:o,fallback="None recorded"}:{opportunity:Opportunity;fallback?:string}){
 const selected=!!o.decision&&o.decision!=="Restore";
 return <span data-recorded-decision={selected?o.decision:undefined} className={selected?"inline-flex rounded-md border border-emerald-500 bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-900":"text-xs text-slate-400"}>{o.decision||fallback}</span>;
}

export function ReviewDecisionButtons({opportunity:o,data,now,busy,onDecision,onRestore,className=button}:{opportunity:Opportunity;data:Registry;now:Date;busy:boolean;onDecision:(id:string,action:PursuitAction)=>void;onRestore?:(id:string,action:PursuitAction)=>void;className?:string}){
 const allowed=allowedDecisionActions(o,now);
 const disabled=!data.writable||busy||data.integrityIssues.length>0;
 const review=allowed.includes("Pursue");
 return <>
  {review?(["Pursue","Archive"] as const).map(action=>allowed.includes(action)&&<button key={action} aria-pressed={o.decision===action} className={className+(o.decision===action?" border-emerald-500 bg-emerald-100 text-emerald-900 font-semibold hover:bg-emerald-100":" disabled:opacity-40")} style={o.decision===action?{opacity:1}:undefined} disabled={disabled||o.decision===action} onClick={()=>{if(o.decision!==action&&allowedDecisionActions(o,new Date()).includes(action))onDecision(o.id,action);}}>{action}</button>):allowed.includes("Restore")&&onRestore&&<button className={className+" disabled:opacity-40"} disabled={disabled} title="Return to open review" onClick={()=>onRestore(o.id,"Restore")}>Restore</button>}
  {data.shareEnabled&&<OpportunityShare opportunity={o} className={className}/>}
 </>;
}
