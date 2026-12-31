import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ProposalLifecycleDashboard } from "@/components/proposal-lifecycle-dashboard";
import { emptyProposal, type ProposalRecord } from "@/lib/proposal-lifecycle";
const today="2026-12-29";
const pending:ProposalRecord={...emptyProposal("synthetic-expired"),status:"submitted",submittedOn:"2026-12-01",ownerId:"owner",correspondenceRef:"thread"};
const won:ProposalRecord={...emptyProposal("synthetic-won"),status:"won",submittedOn:"2026-12-01",resolvedOn:"2026-12-15"};
const opportunities=[{id:pending.opportunityId,issuer:"Synthetic prior bid"},{id:won.opportunityId,issuer:"Synthetic award"}];
describe("proposal lifecycle dashboard",()=>{
 it("distinguishes unavailable data from genuinely empty data",()=>{
  const {rerender}=render(<ProposalLifecycleDashboard records={null} opportunities={opportunities} today={today}/>);
  expect(screen.getByRole("status")).toHaveTextContent("unavailable");
  expect(screen.queryByRole("table")).toBeNull();
  rerender(<ProposalLifecycleDashboard records={[]} opportunities={opportunities} today={today}/>);
  expect(screen.getByText("No matching proposal records.")).toBeInTheDocument();
 });
 it("shows recorded outcomes and allows due-only filtering independently of procurement dates",()=>{
  render(<ProposalLifecycleDashboard records={[pending,won]} opportunities={opportunities} today={today}/>);
  expect(screen.getByText("Synthetic prior bid")).toBeInTheDocument();
  expect(screen.getByText("Synthetic award")).toBeInTheDocument();
  expect(screen.getByText("2026-12-22 · overdue")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Proposal status"),{target:{value:"follow-up"}});
  expect(screen.queryByText("Synthetic award")).toBeNull();
  expect(within(screen.getByRole("table")).getByText("Reference recorded; verify original thread before drafting")).toBeInTheDocument();
  expect(screen.queryByRole("button",{name:/send/i})).toBeNull();
 });
 it("opens an exact historical record without changing status",()=>{
  const select=vi.fn();
  render(<ProposalLifecycleDashboard records={[pending]} opportunities={opportunities} today={today} account="owner" onSelect={select}/>);
  fireEvent.click(screen.getByRole("button",{name:"Synthetic prior bid"}));
  expect(select).toHaveBeenCalledWith(pending.opportunityId);
  expect(screen.getByText("Me")).toBeInTheDocument();
 });
 it("flags missing owner/thread and unresolved identity, without exposing references",()=>{
  render(<ProposalLifecycleDashboard records={[{...pending,ownerId:null,correspondenceRef:null}]} opportunities={[]} today={today}/>);
  expect(screen.getByText("Opportunity identity unavailable")).toBeInTheDocument();
  expect(screen.getByText("Reconcile opportunity first")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("1 without an owner");
 });
 it("fails closed on duplicate proposal records",()=>{
  render(<ProposalLifecycleDashboard records={[pending,pending]} opportunities={opportunities} today={today}/>);
  expect(screen.getByRole("alert")).toHaveTextContent("reconciliation");
  expect(screen.queryByRole("table")).toBeNull();
 });
});
