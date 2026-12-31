import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {ProposalDetailsEditor} from "@/components/proposal-details-editor";
import {emptyProposal} from "@/lib/proposal-lifecycle";
afterEach(cleanup);
const record={...emptyProposal("fixture"),revision:1};
const detail={opportunityId:"fixture",baseRevision:1,stage:"awaiting-approval" as const,submissionMethod:null,proposalDocumentUrl:null};
describe("v2 controlled details UI",()=>{
 it("never guesses an approval stage for a legacy record",()=>{
  render(<ProposalDetailsEditor record={record} authoritativeDetails={null} today="2026-12-31" canWrite={true} save={vi.fn()}/>);
  expect(screen.getByLabelText("Proposal stage")).toHaveValue("");
  expect(screen.getByLabelText("Actual submission method")).toBeDisabled();
 });
 it("requires explicit save and checks the exact expected base revision",async()=>{
  const save=vi.fn(async(candidate)=>({record:{...record,revision:2},details:candidate}));
  render(<ProposalDetailsEditor record={record} authoritativeDetails={detail} today="2026-12-31" canWrite={true} save={save}/>);
  fireEvent.change(screen.getByLabelText("Proposal stage"),{target:{value:"ready-to-submit"}});
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Save additional details"}));
  expect(await screen.findByRole("status")).toHaveTextContent("Details saved");
  expect(save).toHaveBeenCalledWith({...detail,baseRevision:2,stage:"ready-to-submit"},1);
 });
 it("fails closed for stale sidecar",()=>{
  render(<ProposalDetailsEditor record={record} authoritativeDetails={{...detail,baseRevision:2}} today="2026-12-31" canWrite={true} save={vi.fn()}/>);
  expect(screen.getByRole("alert")).toHaveTextContent("require reconciliation");
  expect(screen.queryByRole("button",{name:"Save additional details"})).toBeNull();
 });
});
