import { Globe } from "lucide-react";
import type { Opportunity } from "@/lib/registry-model";
import { isEuropeanEngagement } from "@/lib/european-engagement";

export function EuropeanEngagementTag({opportunity:o}:{opportunity:Opportunity}){
 if(!isEuropeanEngagement(o))return null;
 return <span className="ml-2 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border border-amber-600 bg-amber-100 px-2 py-0.5 align-middle text-xs font-semibold text-amber-900" title="European engagement: review recorded eligibility, delivery and local presence requirements separately."><Globe aria-hidden="true" className="size-3 shrink-0"/>European Engagement</span>;
}
export function EuropeanEngagementDetails({opportunity:o}:{opportunity:Opportunity}){
 if(!isEuropeanEngagement(o))return null;
 return <section className="mt-3 space-y-1 text-sm"><h4 className="font-semibold">European engagement considerations</h4><p className="text-xs">Review the recorded eligibility, delivery and presence requirements before pursuing. The tag alone does not establish a mandatory local presence.</p><p className="whitespace-pre-wrap">{o.notes||"Specific requirements have not been recorded; review the official solicitation."}</p></section>;
}
