import { Button } from "@/components/ui/button";
import { budgetDisplay, displayReviewDeadline, reviewDisposition, reviewStaffing, scopeDetail } from "@/lib/opportunity-review";
import type { Opportunity, Registry } from "@/lib/registry-model";

// Both entry points use the identical opportunity-specific, read-only handoff.
// It carries only the recorded scope, snapshot and suggestions, never a save.
export function teamBuilderLink(o:Opportunity,data:Registry){
 const url=new URL("https://hph-command-hub.vercel.app/consultants/consultants.html");
 url.searchParams.set("opportunity",o.id);
 url.hash=new URLSearchParams({context:JSON.stringify({id:o.id,issuer:o.issuer.slice(0,200),scope:(scopeDetail(o).overview+" "+scopeDetail(o).components.join(" ")).slice(0,2000),version:3,snapshot:{budget:budgetDisplay(o,data.activity),deadline:displayReviewDeadline(o.deadline),disposition:reviewDisposition(o),retrievedAt:data.retrievedAt},roles:reviewStaffing(o,data.activity).roles})}).toString();
 return url.href;
}
 
export function OpportunityTeamBuilder({opportunity:o,data,headingLevel=4}:{opportunity:Opportunity;data:Registry;headingLevel?:3|4}){
 const Heading=headingLevel===3?"h3":"h4";
 const href=teamBuilderLink(o,data);
 const plan=reviewStaffing(o,data.activity);
 return <div className="mt-3 space-y-2">
  <Heading className="font-semibold">{headingLevel===4?<a className="text-teal-300 underline" href={href}>Suggested roles and responsibilities</a>:"Suggested roles and responsibilities"}</Heading>
  {plan.roles.length>0?<><p className="text-xs text-muted-foreground">{plan.roles.length} suggested {plan.roles.length===1?"role":"roles"} · {plan.budget.amount===null?"Budget unconfirmed; lean starting team":plan.budget.basis==="range"?"Sized to lower end of published range":"Sized to working budget"}{plan.provisional?" · Confirm scope/fee before staffing":""}. Combine compatible responsibilities; not a headcount or fee commitment.</p>
  <ul className="list-disc space-y-1 pl-5 text-sm">{plan.roles.map(role=><li key={role.label}><strong>{role.label}</strong> · {role.duties}</li>)}</ul></>:<p className="text-sm text-muted-foreground">Insufficient recorded scope to recommend roles. Review the RFP before staffing.</p>}
  <Button variant="outline" asChild><a href={href}>Open Team Builder</a></Button>
 </div>;
}

