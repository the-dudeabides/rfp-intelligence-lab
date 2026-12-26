import { isReview, lifecycle, type Opportunity } from "./registry-model";

// Visibility is independent from the canonical lifecycle and issuer verification.
// Only actionable solicitation records (or existing explicit pursuit decisions) enter review.
export function isGeneralOpportunity(o:Opportunity,now:Date):boolean {
 const life=lifecycle(o,now);
 return life==="Active"||(life==="Verification"&&(isReview(o)||["Pursue","Shortlist"].includes(o.decision??"")));
}
export function requiresVerification(o:Opportunity,now:Date):boolean {
 const life=lifecycle(o,now);
 // Incoming Research records can have a reported date yet still need issuer, amendment,
 // availability or cutoff verification. An exact operator-intake notes marker retains
 // that uncertainty without fabricating a cutoff or changing canonical lifecycle.
 const marker=o.notes.split(/\r?\n/).map(line=>line.trim()).filter(line=>line==="Verification status: Required"||line==="Verification status: Resolved").at(-1);
 return life==="Verification"||(life==="Active"&&marker==="Verification status: Required");
}
