import { Globe } from "lucide-react";
import type { Opportunity } from "@/lib/registry-model";
import { INTERNATIONAL_LABEL, internationalConsiderations, isInternationalEngagement } from "@/lib/european-engagement";

export function InternationalEngagementTag({opportunity:o}:{opportunity:Opportunity}){
 if(!isInternationalEngagement(o))return null;
 return <span className="ml-2 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border border-amber-600 bg-amber-100 px-2 py-0.5 align-middle text-xs font-semibold text-amber-900" title="International engagement: review recorded eligibility, delivery and local presence requirements separately."><Globe aria-hidden="true" className="size-3 shrink-0"/>{INTERNATIONAL_LABEL}</span>;
}
export function InternationalEngagementDetails({opportunity:o}:{opportunity:Opportunity}){
 if(!isInternationalEngagement(o))return null;
 const details=internationalConsiderations(o);
 return <section className="mt-3 space-y-1 text-sm"><h4 className="font-semibold">International engagement considerations</h4><p className="text-xs">The tag alone does not establish a mandatory local presence.</p>{details.length?<ul className="list-disc pl-5 text-xs">{details.map((detail,i)=><li key={i}>{detail}</li>)}</ul>:<p className="text-xs">Review the official solicitation and recorded evidence for geographic eligibility and delivery requirements.</p>}</section>;
}
