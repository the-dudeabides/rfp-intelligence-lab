import { Button } from "@/components/ui/button";
import { budgetDisplay, displayReviewDeadline, reviewDisposition, reviewRoles, scopeDetail, suggestedResponsibility } from "@/lib/opportunity-review";
import type { Opportunity, Registry } from "@/lib/registry-model";

// Both entry points use the identical opportunity-specific, read-only handoff.
// It carries only the recorded scope, snapshot and suggestions, never a save.
export function teamBuilderLink(o:Opportunity,data:Registry){
 const url=new URL("https://hph-command-hub.vercel.app/consultants/consultants.html");
 url.searchParams.set("opportunity",o.id);
 url.hash=new URLSearchParams({context:JSON.stringify({id:o.id,issuer:o.issuer.slice(0,200),scope:(scopeDetail(o).overview+" "+scopeDetail(o).components.join(" ")).slice(0,2000),version:2,snapshot:{budget:budgetDisplay(o,data.activity),deadline:displayReviewDeadline(o.deadline),disposition:reviewDisposition(o),retrievedAt:data.retrievedAt},roles:reviewRoles(o).map(label=>({label,duties:suggestedResponsibility(label)}))})}).toString();
 return url.href;
}
 
export function OpportunityTeamBuilder({opportunity:o,data,headingLevel=4}:{opportunity:Opportunity;data:Registry;headingLevel?:3|4}){
 const Heading=headingLevel===3?"h3":"h4";
 const href=teamBuilderLink(o,data);
 return <div className="mt-3 space-y-2">
  <Heading className="font-semibold">{headingLevel===4?<a className="text-teal-300 underline" href={href}>Suggested roles and responsibilities</a>:"Suggested roles and responsibilities"}</Heading>
  <ul className="list-disc space-y-1 pl-5 text-sm">{reviewRoles(o).map(role=><li key={role}><strong>{role}</strong> · {suggestedResponsibility(role)}</li>)}</ul>
  <Button variant="outline" asChild><a href={href}>Open Team Builder</a></Button>
 </div>;
}
