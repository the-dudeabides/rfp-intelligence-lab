import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProposalLifecycleEditor } from "@/components/proposal-lifecycle-editor";
import { emptyProposal, nextProposal, type ProposalRecord } from "@/lib/proposal-lifecycle";
const today="2026-12-29";
describe("proposal lifecycle editor",()=>{
 it("does not save until explicitly requested, rejects missing date, then calls the guarded adapter",async()=>{
  const record=emptyProposal("synthetic-editor");
  const save=vi.fn(async(candidate:ProposalRecord,revision:number)=>nextProposal(record,candidate,revision,today));
  render(<ProposalLifecycleEditor record={record} today={today} save={save}/>);
  fireEvent.change(screen.getByLabelText("Status"),{target:{value:"submitted"}});
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Save proposal"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("submission date");
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Actual submission date"),{target:{value:today}});
  fireEvent.click(screen.getByRole("button",{name:"Save proposal"}));
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({status:"submitted",submittedOn:today}),0);
  expect(await screen.findByRole("status")).toHaveTextContent("saved");
 });
 it("locks editing after an ambiguous or mismatched save receipt",async()=>{
  const record=emptyProposal("synthetic-ambiguous");
  const save=vi.fn(async()=>({...record,revision:1,opportunityId:"different"}));
  render(<ProposalLifecycleEditor record={record} today={today} save={save}/>);
  fireEvent.click(screen.getByRole("button",{name:"Save proposal"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Refresh the authoritative record");
  expect(screen.getByRole("button",{name:"Save proposal"})).toBeDisabled();
 });
 it("closes terminal records to normal edits and contains no sending or submit-proposal action",()=>{
  const record:ProposalRecord={...emptyProposal("closed"),status:"won",submittedOn:"2026-12-01",resolvedOn:"2026-12-15"};
  const save=vi.fn();
  render(<ProposalLifecycleEditor record={record} today={today} save={save}/>);
  expect(screen.getByRole("button",{name:"Save proposal"})).toBeDisabled();
  expect(screen.queryByRole("button",{name:/send|submit proposal/i})).toBeNull();
 });
});
