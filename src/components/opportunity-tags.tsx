import { opportunityTags, type FilterKey, type OpportunityFilters } from "@/lib/opportunity-filters";
import { isInternationalEngagement } from "@/lib/european-engagement";
import { geography } from "@/lib/opportunity-filters";
import { budgetDisplay } from "@/lib/opportunity-review";
import { projectTimeframe } from "@/lib/opportunity-decision-controls";
import { assessQualification } from "@/lib/qualification-assessment";
import type { Opportunity, Registry } from "@/lib/registry-model";
export function OpportunityTags({opportunity,data,now,filters,onFilter}:{opportunity:Opportunity;data:Registry;now:Date;filters?:OpportunityFilters|undefined;onFilter?:((key:FilterKey,value:string)=>void)|undefined}){
 const assessment=assessQualification(data,opportunity,now);
 const fit=assessment.label==="Requires Verification"?"Fit pending":assessment.label.replace(" · Requires Verification","");
 const tags=opportunityTags(opportunity,data,now).filter(tag=>!(tag.key==="quality"&&tag.value==="verification"));
 const prioritized=[...tags.filter(tag=>tag.key==="budget"),...tags.filter(tag=>tag.key==="duration"),...tags.filter(tag=>tag.key!=="budget"&&tag.key!=="duration")];
 return <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Opportunity categories">
  {assessment.applicable&&<span data-testid="qualification-fit" title={assessment.label+" — "+assessment.service.evidence} className={"inline-flex rounded-full border px-2 py-0.5 text-xs font-medium leading-5 "+(assessment.label.includes("Requires Verification")?"border-amber-400 bg-amber-50 text-amber-900":assessment.label==="Does Not Meet Criteria"?"border-red-400 bg-red-50 text-red-900":"border-[#b9a93c] bg-[#f4efcd] text-[#29230a]")}>{fit}</span>}
  {prioritized.map(({key,value,label})=>{
   const display=key==="budget"?"Budget: "+budgetDisplay(opportunity,data.activity).replace(/ \((published|reported|published range)\)$/,""):key==="duration"?"Duration: "+(projectTimeframe(opportunity,data)==="Research required"?"Unknown":projectTimeframe(opportunity,data)):label;
   const selected=filters?.[key]===value;
   const style="inline-flex max-w-full items-center rounded-full border px-2 py-0.5 text-xs leading-5 "+(selected?"border-[#b9a93c] bg-[#f4efcd] font-semibold text-[#29230a]":"border-border bg-background text-foreground");
   return onFilter?<button type="button" key={key+":"+value} aria-label={"Filter by "+label} aria-pressed={selected} title={"Filter by "+label} className={style+" hover:border-[#b9a93c] focus-visible:outline-2 focus-visible:outline-offset-2"} onClick={()=>onFilter(key,selected?"all":value)}>{display}</button>:<span key={key+":"+value} className={style}>{display}</span>;
  })}
  {geography(opportunity)==="north-america"&&isInternationalEngagement(opportunity)&&<span title="Existing non-US engagement flag; included in the North America filter" className="inline-flex rounded-full border border-border px-2 py-0.5 text-xs leading-5">Non-US engagement</span>}
 </div>;
}
