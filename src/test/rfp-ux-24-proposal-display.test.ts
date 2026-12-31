import {describe,it,expect} from "vitest";
import {emptyProposal,proposalDisplay,readProposalList} from "@/lib/proposal-lifecycle";
const today="2026-12-31";
const draft={...emptyProposal("draft"),revision:1};
const submitted={...emptyProposal("submitted"),revision:2,status:"submitted" as const,submittedOn:"2026-12-01",expectedDecisionOn:"2026-12-20"};
describe("RFP-UX-24 authoritative proposal projection",()=>{
 it("distinguishes unavailable, untracked and actual draft",()=>{
  expect(proposalDisplay(null,"draft",today).label).toBe("Proposal status unavailable");
  expect(proposalDisplay([],"draft",today).label).toBe("Not yet tracked");
  expect(proposalDisplay([draft],"draft",today).label).toBe("In development");
 });
 it("shows recorded submission and overdue follow-up independent of opportunity deadline",()=>{
  expect(proposalDisplay([submitted],"submitted",today)).toEqual({label:"Submitted / awaiting decision",submittedOn:"2026-12-01",followUpOn:"2026-12-20",followUpState:"overdue"});
 });
 it("rejects duplicates, zero revisions, invalid or incomplete payloads",()=>{
  for(const body of [{records:[draft,draft],canWrite:true},{records:[emptyProposal("x")],canWrite:true},{records:[{...submitted,submittedOn:null}],canWrite:true},{records:[]}])expect(()=>readProposalList(body,today)).toThrow();
 });
 it("allows an authoritative empty, read-only response",()=>expect(readProposalList({records:[],canWrite:false},today)).toEqual({records:[],canWrite:false}));
});
