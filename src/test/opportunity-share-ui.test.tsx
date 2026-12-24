import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpportunityShare } from "../components/opportunity-share";
import type { Opportunity } from "../lib/registry-model";
const opportunity:Opportunity={id:"RFP-FIXTURE",issuer:"Synthetic RFP",scope:"Planning",type:"RFP",deadline:"2027-02-01",budget:null,basis:"Unknown",state:"Research",notes:"",url:"",version:1};
const preview={from:"lab@example.com",to:"reviewer@example.com",subject:"Share RFP",text:"Opportunity preview",approval:"opaque-approval"};
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("Share dialog",()=>{
 it("loads preview, invalidates it when note changes, then sends only on approval",async()=>{
  const call=vi.fn()
    .mockResolvedValueOnce(Response.json(preview))
    .mockResolvedValueOnce(Response.json({...preview,text:"Updated preview",approval:"updated-approval"}))
    .mockResolvedValueOnce(Response.json({ok:true,to:preview.to}));
  vi.stubGlobal("fetch",call);
  render(<OpportunityShare opportunity={opportunity} className="button"/>);
  fireEvent.click(screen.getByRole("button",{name:"Share Synthetic RFP"}));
  await screen.findByText("Opportunity preview");
  expect(call).toHaveBeenCalledTimes(1);
  expect(JSON.parse(call.mock.calls[0]![1].body).phase).toBe("preview");
  fireEvent.change(screen.getByRole("textbox",{name:"Personal note (optional)"}),{target:{value:"Worth reviewing"}});
  expect(screen.getByRole("button",{name:"Approve & send"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Refresh preview"}));
  await screen.findByText("Updated preview");
  expect(call).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button",{name:"Approve & send"}));
  await screen.findByText("Opportunity shared with "+preview.to+".");
  expect(call).toHaveBeenCalledTimes(3);
  expect(JSON.parse(call.mock.calls[2]![1].body)).toEqual({phase:"send",approval:"updated-approval"});
 });
 it("requires a new recipient-specific preview before a self-test send",async()=>{
  const self="lab@example.com";
  const call=vi.fn()
    .mockResolvedValueOnce(Response.json(preview))
    .mockResolvedValueOnce(Response.json({...preview,to:self,text:"Self-test preview",approval:"self-approval"}))
    .mockResolvedValueOnce(Response.json({ok:true,to:self}));
  vi.stubGlobal("fetch",call);
  render(<OpportunityShare opportunity={opportunity} className="button"/>);
  fireEvent.click(screen.getByRole("button",{name:"Share Synthetic RFP"}));
  await screen.findByText("Opportunity preview");
  const recipient=screen.getByRole("textbox",{name:"Recipient email"});
  expect(recipient).toHaveValue(preview.to);
  fireEvent.change(recipient,{target:{value:self}});
  expect(screen.getByRole("button",{name:"Approve & send"})).toBeDisabled();
  expect(call).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button",{name:"Refresh preview"}));
  await screen.findByText("Self-test preview");
  expect(JSON.parse(call.mock.calls[1]![1].body)).toEqual({phase:"preview",id:opportunity.id,note:"",recipient:self});
  expect(screen.getByRole("region",{name:"Email preview"})).toHaveTextContent("To: "+self);
  expect(screen.getByRole("button",{name:"Approve & send"})).toBeEnabled();
  fireEvent.click(screen.getByRole("button",{name:"Approve & send"}));
  await screen.findByText("Opportunity shared with "+self+".");
  expect(JSON.parse(call.mock.calls[2]![1].body)).toEqual({phase:"send",approval:"self-approval"});
 });
 it("keeps sending disabled when the entered recipient is rejected",async()=>{
  const call=vi.fn()
    .mockResolvedValueOnce(Response.json(preview))
    .mockResolvedValueOnce(Response.json({error:"Enter your own or the other approved HPH email address."},{status:400}));
  vi.stubGlobal("fetch",call);
  render(<OpportunityShare opportunity={opportunity} className="button"/>);
  fireEvent.click(screen.getByRole("button",{name:"Share Synthetic RFP"}));
  await screen.findByText("Opportunity preview");
  fireEvent.change(screen.getByRole("textbox",{name:"Recipient email"}),{target:{value:"outside@example.com"}});
  expect(screen.getByRole("button",{name:"Approve & send"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Refresh preview"}));
  await screen.findByText("Enter your own or the other approved HPH email address.");
  expect(screen.getByRole("button",{name:"Approve & send"})).toBeDisabled();
  expect(call).toHaveBeenCalledTimes(2);
 });
 it("cancel never sends the opportunity",async()=>{
  const call=vi.fn().mockResolvedValueOnce(Response.json(preview));
  vi.stubGlobal("fetch",call);
  render(<OpportunityShare opportunity={opportunity} className="button"/>);
  fireEvent.click(screen.getByRole("button",{name:"Share Synthetic RFP"}));
  await screen.findByText("Opportunity preview");
  fireEvent.click(screen.getByRole("button",{name:"Cancel"}));
  await waitFor(()=>expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(call).toHaveBeenCalledTimes(1);
 });
});
