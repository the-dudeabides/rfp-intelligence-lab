import { describe, expect, it } from "vitest";
import { draftFollowUp, easternDay, emptyProposal, followUp, nextProposal, proposalSummary, validateProposal } from "@/lib/proposal-lifecycle";
const today="2026-12-29";
const draft=emptyProposal("synthetic-1");
const submitted=nextProposal(draft,{...draft,status:"submitted",submittedOn:"2026-12-01",ownerId:"synthetic-owner",correspondenceRef:"synthetic-thread"},0,today);

describe("proposal lifecycle: independent of opportunity disposition",()=>{
 it("never infers an actual submission from an opportunity ID",()=>{
  expect(draft.status).toBe("draft");
  expect(draft.submittedOn).toBeNull();
  expect(followUp(draft,today).state).toBe("not-applicable");
 });
 it("requires an actual valid nonfuture submission date",()=>{
  for(const submittedOn of [null,"2026-02-30","2026-12-30","2026-12-1"]) {
   expect(()=>validateProposal({...draft,status:"submitted",submittedOn},today)).toThrow();
  }
 });
 it("keeps ISO calendar dates in Eastern time",()=>{
  expect(easternDay(new Date("2026-12-30T03:00:00Z"))).toBe(today);
  expect(easternDay(new Date("2026-12-30T05:00:00Z"))).toBe("2026-12-30");
 });
 it("requires optimistic revision and exact opportunity identity",()=>{
  expect(submitted.revision).toBe(1);
  expect(()=>nextProposal(submitted,submitted,0,today)).toThrow("Stale");
  expect(()=>nextProposal(submitted,{...submitted,opportunityId:"other"},1,today)).toThrow("Stale");
 });
 it("rejects incorrect date ordering, terminal outcome without date, and backwards transitions",()=>{
  expect(()=>validateProposal({...submitted,expectedDecisionOn:"2026-11-30"},today)).toThrow();
  expect(()=>nextProposal(submitted,{...submitted,status:"won"},1,today)).toThrow();
  expect(()=>nextProposal(submitted,{...submitted,status:"draft",submittedOn:null},1,today)).toThrow();
  expect(()=>nextProposal(draft,{...draft,status:"won",submittedOn:"2026-12-01",resolvedOn:today},0,today)).toThrow("Invalid");
  expect(()=>nextProposal(submitted,{...submitted,submittedOn:"2026-12-02"},1,today)).toThrow("cannot be rewritten");
 });
 it("keeps submitted proposals actionable after procurement expiry independently of procurement deadline",()=>{
  expect(followUp(submitted,today)).toMatchObject({state:"overdue",dueOn:"2026-12-22",basis:"elapsed"});
  expect(followUp(submitted,"2026-12-22").state).toBe("due");
  expect(followUp(submitted,"2026-12-21").state).toBe("upcoming");
 });
 it("prioritizes a known expected date then schedules from an explicit follow-up",()=>{
  const dated={...submitted,expectedDecisionOn:"2026-12-29"};
  expect(followUp(dated,today)).toMatchObject({state:"due",basis:"issuer-date"});
  const updated=nextProposal(dated,{...dated,lastFollowUpOn:today},1,today);
  expect(followUp(updated,today)).toMatchObject({state:"upcoming",dueOn:"2027-01-19",basis:"elapsed"});
  expect(()=>nextProposal(updated,{...updated,lastFollowUpOn:null},2,today)).toThrow("rolled back");
 });
 it("requires verified exact original thread, known owner and due state; draft-only body and idempotency key",()=>{
  const a=draftFollowUp(submitted,today,"synthetic-thread");
  expect(a.body).toContain("selection timeline");
  expect(a.key).toBe(followUp(submitted,today).key);
  expect(draftFollowUp(submitted,today,"synthetic-thread")).toEqual(a);
  expect(()=>draftFollowUp(submitted,today,"other-thread")).toThrow();
  expect(()=>draftFollowUp({...submitted,ownerId:null},today,"synthetic-thread")).toThrow();
  expect(()=>draftFollowUp({...submitted,correspondenceRef:null},today,"synthetic-thread")).toThrow();
  expect(()=>draftFollowUp(submitted,"2026-12-21","synthetic-thread")).toThrow();
 });
 it("stops follow-up after actual resolution and disallows reopening or editing resolved follow-up",()=>{
  const won=nextProposal(submitted,{...submitted,status:"won",resolvedOn:today},1,today);
  expect(followUp(won,today).state).toBe("not-applicable");
  expect(()=>draftFollowUp(won,today,"synthetic-thread")).toThrow();
  expect(()=>nextProposal(won,{...won,status:"submitted",resolvedOn:null},2,today)).toThrow();
  expect(()=>nextProposal(won,{...won,lastFollowUpOn:today},2,today)).toThrow();
 });
 it("tracks outcome, overdue, and unresolved ownership separately, rejecting duplicates",()=>{
  const other={...submitted,opportunityId:"synthetic-2",ownerId:null,correspondenceRef:null};
  expect(proposalSummary([submitted,other],today)).toMatchObject({submitted:2,overdue:2,needsOwner:1,needsCorrespondence:1});
  expect(()=>proposalSummary([submitted,submitted],today)).toThrow("Duplicate");
 });
 it("validates configurable interval, leap dates, and rejects unknown fields",()=>{
  expect(()=>validateProposal({...submitted,followUpDays:0},today)).toThrow();
  expect(()=>validateProposal({...submitted,followUpDays:91},today)).toThrow();
  expect(validateProposal({...submitted,submittedOn:"2024-02-29"},today).submittedOn).toBe("2024-02-29");
  expect(()=>validateProposal({...submitted,arbitrary:true},today)).toThrow();
 });
});
