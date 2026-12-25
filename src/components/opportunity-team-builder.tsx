import { projectTimeframe } from "@/lib/opportunity-decision-controls";
import { Button } from "@/components/ui/button";
import { budgetDisplay, displayReviewDeadline, reviewDisposition, reviewStaffing, scopeDetail } from "@/lib/opportunity-review";
import type { Opportunity, Registry } from "@/lib/registry-model";

// Both entry points use the identical opportunity-specific, read-only handoff.
// It carries only the recorded scope, snapshot and suggestions, never a save.
export function teamBuilderLink(o:Opportunity,data:Registry){
 const url=new URL("https://hph-command-hub.vercel.app/consultants/consultants.html");
 url.searchParams.set("opportunity",o.id);
 url.hash=new URLSearchParams({context:JSON.stringify({id:o.id,issuer:o.issuer.slice(0,200),scope:(scopeDetail(o).overview+" "+scopeDetail(o).components.join(" ")).slice(0,2000),version:3,snapshot:{budget:budgetDisplay(o,data.activity),deadline:displayReviewDeadline(o.deadline),timeframe:projectTimeframe(o,data),disposition:reviewDisposition(o),retrievedAt:data.retrievedAt},roles:reviewStaffing(o,data.activity).roles})}).toString();
 return url.href;
}
 
export function OpportunityTeamBuilder({opportunity:o,data,headingLevel=4}:{opportunity:Opportunity;data:Registry;headingLevel?:3|4}){
 const Heading=headingLevel===3?"h3":"h4";
 const href=teamBuilderLink(o,data);
 const plan=reviewStaffing(o,data.activity);
 return <div className="mt-3 space-y-2">
  <Heading className="font-semibold">{headingLevel===4?<a className="text-teal-300 underline" href={href}>Suggested roles and responsibilities</a>:"Suggested roles and responsibilities"}</Heading>
  <p className="text-xs text-muted-foreground">Darian as principal + {plan.roles.length-1} delivery {plan.roles.length===2?"role":"roles"} · {plan.budget.amount===null?"Budget unconfirmed; lean starting team":plan.budget.basis==="qualified"?"Budget terms require confirmation":plan.budget.basis==="range"?"Budget guidance uses the lower end of the published range":"Working budget informs staffing, not a hard limit"}{plan.provisional?" · Confirm scope/fee before staffing":""}. Recommended team only; validate actual hours, compensation, margin and availability.</p>
  {plan.commercialReview?<p className="text-xs text-muted-foreground">Scope may strain the available budget on a directional effort and cost comparison. Validate deliverables, hours, fees and margin before committing; do not assume combined specialties are feasible for one person.</p>:null}
  {plan.eligibilityWarning?<p className="text-xs text-muted-foreground">Notice may restrict staffing to an individual consultant. Confirm eligibility and whether principal oversight can be included.</p>:null}
  <p className="text-xs text-muted-foreground">Project timeframe: {projectTimeframe(o,data)}</p>
  <ul className="list-disc space-y-1 pl-5 text-sm">{plan.roles.map(role=><li key={role.label}><strong>{role.label}</strong> · {role.duties}</li>)}</ul>
  <Button variant="outline" asChild><a href={href}>Open Team Builder</a></Button>
 </div>;
}

