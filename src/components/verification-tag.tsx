import { requiresVerification } from "@/lib/opportunity-visibility";
import type { Opportunity } from "@/lib/registry-model";
export function VerificationTag({opportunity,now=new Date()}:{opportunity:Opportunity;now?:Date}){
 return requiresVerification(opportunity,now)?<span className="ml-2 inline-block rounded border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900" title="Recorded solicitation requires deadline, source or availability research; not independently verified.">Verification required</span>:null;
}
