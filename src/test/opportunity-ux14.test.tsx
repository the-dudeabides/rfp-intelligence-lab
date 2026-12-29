import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";

const date=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const row=(id:string,issuer:string,offset:number,url:string)=>[id,issuer,"Strategic planning","RFP",date(offset),25000,"ceiling 25000","Research","Internal milestone trace",url,1];
const fixture=()=>({retrievedAt:new Date().toISOString(),writable:true,shareEnabled:true,writerMode:"intelligence",integrityIssues:[],opportunities:[header,
 row("RFP-P","Pending issuer",1,"https://example.org/procurement"),
 row("RFP-L","Later issuer",18,"https://example.org/procurement"),
 row("RFP-A","Pursued issuer",4,"https://example.org/active.pdf"),
 row("RFP-Z","Expired issuer",-10,"https://example.org/expired")],
 qualification:[],runs:[],sources:[],evidence:[["ID","URL","Evidence origin","Verification status"],["RFP-P","https://example.org/actual-rfp.pdf","Issuer RFP PDF","Original only"]],
 activity:[["ID","Version","Event","Run"],["RFP-A","1","APP:Pursue","APP-1"]]});
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});
function nav(name:string){fireEvent.click(within(screen.getByRole("navigation",{name:"Workspace"})).getByRole("button",{name}));}
function openPending(){fireEvent.click(screen.getByRole("button",{name:/Awaiting your decision [0-9]+/}));}
function urgent(){return document.getElementById("due-soon")!;}
describe("UX-14 unified decision review",()=>{
 it("uses the same review cards and exact source links for navigation and the dashboard filter",async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json(fixture()));vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  openPending();
  const card=()=>screen.getByRole("article",{name:"Review Pending issuer"});
  const original=card().innerHTML;
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.getByText("2 matching records")).toBeTruthy();
  expect(within(card()).getByRole("link",{name:"View RFP"})).toHaveAttribute("href","https://example.org/actual-rfp.pdf");
  expect(screen.queryByRole("article",{name:"Review Pursued issuer"})).toBeNull();
  expect(within(screen.getByRole("article",{name:"Review Later issuer"})).getByRole("link",{name:"View RFP"})).toBeTruthy();
  nav("Opportunities");expect(card().innerHTML).toBe(original);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it.each(["Pursue","Archive"])("records %s from the urgent agenda and synchronizes all counts",async(action)=>{
  const snapshot=fixture();
  const fetcher=vi.fn(async(_url:string,opts?:RequestInit)=>{if(opts?.method==="POST"){const body=JSON.parse(String(opts.body));snapshot.activity.push([body.id,String(body.expectedVersion),"APP:"+body.action,"APP-2"]);return Response.json({ok:true,run:"APP-2"});}return Response.json(snapshot);});
  vi.stubGlobal("fetch",fetcher);render(<RfpWorkspace/>);await screen.findByText("Connected");
  const entry=within(urgent()).getByRole("article",{name:"Review Pending issuer"});
  expect(within(entry).getByRole("button",{name:"Edit budget"})).toBeEnabled();
  expect(within(entry).getByRole("button",{name:"Edit timeframe"})).toBeEnabled();
  expect(within(entry).queryByRole("button",{name:"Add Notes"})).toBeNull();
  expect(within(entry).queryByRole("button",{name:"Decline"})).toBeNull();
  expect(within(entry).queryByRole("button",{name:"Auto-Pursue"})).toBeNull();
  const controls=within(entry).getAllByRole("button");expect(controls.indexOf(within(entry).getByRole("button",{name:"Pursue"}))).toBeLessThan(controls.indexOf(within(entry).getByRole("button",{name:"Archive"})));expect(controls.indexOf(within(entry).getByRole("button",{name:"Archive"}))).toBeLessThan(controls.indexOf(within(entry).getByRole("button",{name:"Share Pending issuer"})));
  expect(within(entry).getByRole("button",{name:"Share Pending issuer"})).toBeTruthy();
  expect(within(entry).getByRole("link",{name:"View RFP"})).toHaveAttribute("href","https://example.org/actual-rfp.pdf");
  expect(within(entry).getByRole("link",{name:"View RFP"})).toHaveClass("bg-black");
  expect(within(entry).getByText("Budget: $25K")).toBeTruthy();
  expect(within(entry).getByText("Duration: Unknown")).toBeTruthy();
  fireEvent.click(within(entry).getByRole("button",{name:action}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Awaiting your decision 1"})).toBeTruthy());
  expect(snapshot.activity.at(-1)).toEqual(["RFP-P","1","APP:"+action,"APP-2"]);
  if(action==="Pursue"){
   expect(screen.getByRole("button",{name:"In pursuit 2"})).toBeTruthy();
   await waitFor(()=>expect(within(entry).queryByText("Saving pursue…")).toBeNull());
   await waitFor(()=>expect(within(entry).getByRole("combobox",{name:"Move to Pending issuer"})).toBeEnabled());
  }
  else {nav("Archive");expect(within(screen.getByRole("table")).getByText("Pending issuer")).toBeTruthy();nav("Overview");}
  openPending();expect(screen.queryByRole("article",{name:"Review Pending issuer"})).toBeNull();
 });
 it("shows the canonical selection immediately below the review queue and after a fresh mount",async()=>{
  const snapshot=fixture();
  const fetcher=vi.fn(async(_url:string,opts?:RequestInit)=>{if(opts?.method==="POST"){const body=JSON.parse(String(opts.body));snapshot.activity.push([body.id,String(body.expectedVersion),"APP:"+body.action,"APP-2"]);return Response.json({ok:true,run:"APP-2"});}return Response.json(snapshot);});
  vi.stubGlobal("fetch",fetcher);const app=render(<RfpWorkspace/>);await screen.findByText("Connected");nav("Opportunities");
  const card=screen.getByRole("article",{name:"Review Pending issuer"});
  fireEvent.click(within(card).getByRole("button",{name:"Pursue"}));
  const active=()=>document.getElementById("active-opportunities")!;
  await waitFor(()=>expect(within(active()).getByText("Pending issuer")).toBeTruthy());
  expect(active().querySelectorAll('[data-recorded-decision="Pursue"]')).toHaveLength(2);
  expect(document.getElementById("awaiting-decision")!.compareDocumentPosition(active())&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  app.unmount();render(<RfpWorkspace/>);await screen.findByText("Connected");nav("Opportunities");
  expect(within(active()).getByText("Pending issuer")).toBeTruthy();
  expect(active().querySelectorAll('[data-recorded-decision="Pursue"]')).toHaveLength(2);
  fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
  const table=screen.getByRole("table");const row=within(table).getByText("Pending issuer").closest("tr")!;
  const selected=within(row).getByRole("button",{name:"Pursue"});
  expect(selected).toHaveAttribute("aria-pressed","true");expect(selected).toBeDisabled();
  expect(selected.style.opacity).toBe("1");fireEvent.click(selected);
  expect(fetcher.mock.calls.filter(c=>c[1]?.method==="POST")).toHaveLength(1);
 });
 it("keeps the table compact and audit details collapsed, with source action in each row",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(fixture())));
  render(<RfpWorkspace/>);await screen.findByText("Connected");openPending();
  fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
  const table=screen.getByRole("table");
  expect(within(table).getAllByRole("columnheader").map(x=>x.textContent)).toEqual(["Opportunity","Deadline (PT)","Budget","Project timeframe","Actions"]);
  const row=within(table).getByText("Pending issuer").closest("tr")!;
  expect(within(row).getByRole("link",{name:"View RFP"})).toHaveAttribute("href","https://example.org/actual-rfp.pdf");
  fireEvent.click(within(row).getByText("Pending issuer"));
  expect(within(row.nextElementSibling as HTMLElement).getByText("Internal milestone trace")).not.toBeVisible();
  expect(within(row.nextElementSibling as HTMLElement).getByText("Research and evidence details").closest("details")).not.toHaveAttribute("open");
  expect(within(row.nextElementSibling as HTMLElement).queryByText(/Budget intelligence/i)).toBeNull();
 });
});
