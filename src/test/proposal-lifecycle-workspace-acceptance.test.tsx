import {afterEach,describe,it,expect,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {ProposalLifecycleWorkspace} from "@/components/proposal-lifecycle-workspace";
import {emptyProposal} from "@/lib/proposal-lifecycle";
const today="2026-12-31";
const opportunities=[{id:"active",issuer:"Active fixture"},{id:"expired",issuer:"Historical fixture"}];
const base={...emptyProposal("expired"),revision:1,status:"submitted" as const,submittedOn:"2026-12-16"};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
describe("UX24 authenticated repository UI contract (synthetic transport only)",()=>{
 it("loads an expired record independently of pursuit and uses exact account header",async()=>{
  const net=vi.fn(async()=>response({records:[base],canWrite:false}));vi.stubGlobal("fetch",net);
  render(<ProposalLifecycleWorkspace opportunities={opportunities} eligibleIds={["active"]} account="fixture-viewer" today={today}/>);
  await screen.findByRole("button",{name:"Historical fixture"});
  fireEvent.click(screen.getByRole("button",{name:"Historical fixture"}));
  expect(screen.getByText("Read-only proposal access.")).toBeInTheDocument();
  expect(screen.queryByRole("button",{name:"Save proposal"})).toBeNull();
  expect(net).toHaveBeenCalledWith("/api/registry/proposals",expect.objectContaining({credentials:"same-origin",headers:{"X-RFP-Preference-Account":"fixture-viewer"},cache:"no-store"}));
 });
 it("allows explicit historical selection without inventing a persisted record",async()=>{
  const net=vi.fn(async()=>response({records:[],canWrite:true}));vi.stubGlobal("fetch",net);
  render(<ProposalLifecycleWorkspace opportunities={opportunities} eligibleIds={["active"]} account="fixture-editor" today={today}/>);
  await screen.findByRole("combobox",{name:"Select proposal"});
  expect(screen.queryByRole("option",{name:/Historical fixture/})).toBeNull();
  fireEvent.click(screen.getByRole("checkbox",{name:/Include historical/}));
  fireEvent.change(screen.getByRole("combobox",{name:"Select proposal"}),{target:{value:"expired"}});
  expect(screen.getByRole("button",{name:"Save proposal"})).toBeInTheDocument();
  expect(net).toHaveBeenCalledTimes(1);
 });
 it("fails closed on an uncertain save and requires refresh instead of retry",async()=>{
  const net=vi.fn(async(_url:string,init?:RequestInit)=>init?.method==="POST"?response({},503):response({records:[base],canWrite:true}));vi.stubGlobal("fetch",net);
  render(<ProposalLifecycleWorkspace opportunities={opportunities} eligibleIds={["active"]} account="fixture-editor" today={today} initialSelected="expired"/>);
  const save=await screen.findByRole("button",{name:"Save proposal"});
  fireEvent.click(save);
  await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Save not confirmed"));
  expect(save).toBeDisabled();
  expect(net.mock.calls.filter(([,init])=>init?.method==="POST")).toHaveLength(1);
 });
});

describe("UX24 v2 workspace integration",()=>{
 const extra={opportunityId:"expired",details:{opportunityId:"expired",baseRevision:1,stage:"awaiting-decision",submissionMethod:"email",proposalDocumentUrl:null},history:[]};
 it("mounts explicit stage editor and saves through the shared revision-bound endpoint",async()=>{
  const changed={...extra.details,baseRevision:2,stage:"shortlisted"};
  const net=vi.fn(async(_url:string,init?:RequestInit)=>init?.method==="POST"?response({record:{...base,revision:2},details:changed}):response({records:[base],canWrite:true,detailsV2:[extra]}));vi.stubGlobal("fetch",net);
  render(<ProposalLifecycleWorkspace opportunities={opportunities} eligibleIds={["active"]} account="fixture-editor" today={today} initialSelected="expired"/>);
  await screen.findByRole("heading",{name:"Proposal stage and submission details"});
  fireEvent.change(screen.getByRole("combobox",{name:"Proposal stage"}),{target:{value:"shortlisted"}});
  fireEvent.click(screen.getByRole("button",{name:"Save additional details"}));
  await waitFor(()=>expect(screen.getByRole("combobox",{name:"Proposal stage"})).toHaveValue("shortlisted"));
  await waitFor(()=>expect(net.mock.calls.filter(([,init])=>init?.method==="POST")).toHaveLength(1));
  const request=net.mock.calls.find(([,init])=>init?.method==="POST")![1]!;
  expect(JSON.parse(String(request.body))).toEqual({record:base,details:changed});
  await waitFor(()=>expect(screen.getByText("Shortlisted",{selector:"td"})).toBeInTheDocument());
 });
 it("fails closed when an authoritative sidecar is stale",async()=>{
  const net=vi.fn(async()=>response({records:[base],canWrite:true,detailsV2:[{...extra,details:{...extra.details,baseRevision:2}}]}));vi.stubGlobal("fetch",net);
  render(<ProposalLifecycleWorkspace opportunities={opportunities} eligibleIds={["active"]} account="fixture-editor" today={today} initialSelected="expired"/>);
  await screen.findByText(/Proposal storage unavailable/);
  expect(screen.queryByRole("button",{name:"Save additional details"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Save proposal"})).toBeNull();
 });
});
