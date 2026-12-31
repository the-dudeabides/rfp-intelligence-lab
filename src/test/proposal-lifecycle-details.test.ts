import {describe,it,expect} from "vitest";
import {emptyProposal} from "@/lib/proposal-lifecycle";
import {validateProposalDetails,validateDetailsUpdate,validateVerifiedHistory,allowedProposalStages} from "@/lib/proposal-lifecycle-details";
const today="2026-12-31";
const draft={...emptyProposal("fixture-id"),revision:1};
const submitted={...draft,revision:2,status:"submitted" as const,submittedOn:"2026-12-16"};
const detail={opportunityId:draft.opportunityId,baseRevision:1,stage:"awaiting-approval",submissionMethod:null,proposalDocumentUrl:null};
describe("UX24 v2 managed proposal contract",()=>{
 it("supports explicit approval stages, never guesses a legacy stage",()=>{
  expect(allowedProposalStages("draft")).toEqual(["in-development","awaiting-approval","ready-to-submit"]);
  expect(validateProposalDetails(draft,null,today)).toBeNull();
  expect(validateProposalDetails(draft,detail,today)?.stage).toBe("awaiting-approval");
 });
 it("rejects a stale revision, wrong opportunity, and stage/status disagreement",()=>{
  for(const d of [{...detail,baseRevision:2},{...detail,opportunityId:"wrong"},{...detail,stage:"shortlisted"},{...detail,submissionMethod:"email"}])expect(()=>validateProposalDetails(draft,d,today)).toThrow();
 });
 it("accepts canonical restricted document links and rejects external or secret-bearing links",()=>{
  expect(validateProposalDetails(draft,{...detail,proposalDocumentUrl:"https://docs.google.com/document/d/example/edit"},today)).not.toBeNull();
  for(const url of ["https://evil.invalid/file/d/example/view","javascript:alert(1)","https://docs.google.com/document/d/example/edit?token=x","https://docs.google.com@evil.invalid/document/d/example/edit","https://drive.google.com/file/d/example/view#secret"])expect(()=>validateProposalDetails(draft,{...detail,proposalDocumentUrl:url},today)).toThrow();
 });
 it("validates new actual method but prevents rewriting it",()=>{
  const saved={...detail,baseRevision:2,stage:"submitted",submissionMethod:"email"};
  expect(validateDetailsUpdate(draft,detail,submitted,saved,today).submissionMethod).toBe("email");
  expect(()=>validateDetailsUpdate(submitted,saved,{...submitted,revision:3},{...saved,baseRevision:3,submissionMethod:"issuer-portal"},today)).toThrow();
 });
 it("rejects fabricated draft history, duplicate receipts, wrong dates and extra private fields",()=>{
  const e={receiptRef:"fixture-receipt",kind:"issuer-submission",occurredOn:"2026-12-16"};
  expect(validateVerifiedHistory(submitted,[e],today)).toHaveLength(1);
  for(const h of [[e,e],[{...e,occurredOn:"2026-12-17"}],[{...e,providerThread:"secret"}]])expect(()=>validateVerifiedHistory(submitted,h,today)).toThrow();
  expect(()=>validateVerifiedHistory(draft,[e],today)).toThrow();
 });
});
