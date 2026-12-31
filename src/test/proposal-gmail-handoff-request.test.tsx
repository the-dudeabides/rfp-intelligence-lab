import {describe,it,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import {emptyProposal,type ProposalRecord} from "@/lib/proposal-lifecycle";
import {proposalGmailHandoff} from "@/lib/proposal-gmail-handoff-request";
import {ProposalGmailHandoff} from "@/components/proposal-gmail-handoff";
const today="2026-12-29", account="owner";
const base:ProposalRecord={...emptyProposal("fixture-id"),revision:1,ownerId:account,status:"submitted",submittedOn:"2026-12-01"};
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("copy-only original-thread handoff",()=>{
 it("requests verification for current owned submission without private correspondence",()=>{
  const p=proposalGmailHandoff(base,account,today,true);
  expect(p?.action).toBe("verify original submission");
  expect(p?.request).toContain('Canonical opportunity ID: "fixture-id"');
  expect(p?.request).toContain("Expected proposal revision: 1");
  expect(p?.request).toContain("Do not send email");
 });
 it("requests due drafts only for previously bound correspondence, without exposing ref",()=>{
  const bound={...base,correspondenceRef:"sensitive-opaque-ref"};
  const p=proposalGmailHandoff(bound,account,today,true);
  expect(p?.action).toBe("prepare original-thread draft");
  expect(p?.request).not.toContain("sensitive-opaque-ref");
  expect(proposalGmailHandoff({...bound,expectedDecisionOn:"2027-01-10"},account,today,true)).toBeNull();
 });
 it("does not permit unowned, unpersisted, terminal, read-only or foreign owner handoff",()=>{
  expect(proposalGmailHandoff(base,"other",today,true)).toBeNull();
  expect(proposalGmailHandoff(base,account,today,false)).toBeNull();
  expect(proposalGmailHandoff({...base,ownerId:null},account,today,true)).toBeNull();
  expect(proposalGmailHandoff({...base,revision:0},account,today,true)).toBeNull();
  expect(proposalGmailHandoff({...base,status:"won",resolvedOn:today},account,today,true)).toBeNull();
  expect(proposalGmailHandoff(emptyProposal("fixture-id"),account,today,true)).toBeNull();
 });
 it("shows explicit verification text and copies only after user click, no fetch",async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined),net=vi.fn();
  vi.stubGlobal("fetch",net);
  const old=Object.getOwnPropertyDescriptor(navigator,"clipboard");
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
  try{
   render(<ProposalGmailHandoff record={base} account={account} today={today} canWrite/>);
   expect(writeText).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole("button",{name:"Copy verification request"}));
   await waitFor(()=>expect(screen.getByText("Request copied. No draft has been created.")).toBeTruthy());
   expect(writeText).toHaveBeenCalledTimes(1);
   expect(net).not.toHaveBeenCalled();
  }finally{if(old)Object.defineProperty(navigator,"clipboard",old);else Reflect.deleteProperty(navigator,"clipboard");}
 });
 it("suppresses request controls for another account",()=>{
  render(<ProposalGmailHandoff record={base} account="other" today={today} canWrite/>);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText("The assigned proposal owner must request the handoff.")).toBeTruthy();
 });
});
