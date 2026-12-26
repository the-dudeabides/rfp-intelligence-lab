import { isReview, lifecycle, type Opportunity } from "./registry-model";

// Visibility is independent from the canonical lifecycle and issuer verification.
// Only actionable solicitation records (or existing explicit pursuit decisions) enter review.
export function isGeneralOpportunity(o:Opportunity,now:Date):boolean {
 const life=lifecycle(o,now);
 return life==="Active"||(life==="Verification"&&(isReview(o)||["Pursue","Shortlist"].includes(o.decision??"")));
}
export function requiresVerification(o:Opportunity,now:Date):boolean {
 return lifecycle(o,now)==="Verification";
}
