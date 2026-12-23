import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { compactBudget, displayReviewDeadline, latestManualNote, noteEvent, scopeDetail } from "@/lib/opportunity-review";
import type { Opportunity } from "@/lib/registry-model";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const headers=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const initial=()=>({retrievedAt:"2026-12-23T12:00:00Z",writable:true,writerMode:"intelligence",integrityIssues:[],
 opportunities:[headers,["RFP-ALPHA","City of Alpharetta","AI assessment roadmap","RFP","2027-01-07 10:00 ET",125000,"ceiling 125000","Research","Internal system note","https://example.org/alpha",1],
 ["RFP-BETA","Example Beta","Research planning","RFP","2027-01-08 17:00 PT",1000,"ceiling 1000","Research","","https://example.org/beta",1]],
 qualification:[],runs:[],sources:[],evidence:[],activity:[["ID","Version","Event","Run"]] as (string|number)[][]});
describe("review experience",()=>{
 it("converts dates and formats budgets without cents",()=>{
  expect(displayReviewDeadline("2027-01-07 10:00 ET")).toBe("1/7/27 7:00 AM PT");
  expect(displayReviewDeadline("2027-07-07 10:00 ET")).toBe("7/7/27 7:00 AM PT");
  expect(displayReviewDeadline("2027-01-07 00:30 ET")).toBe("1/6/27 9:30 PM PT");
  expect(displayReviewDeadline("Rolling")).toBe("Rolling");
  expect(compactBudget(125000)).toBe("$125K");
 });
 it("moves a confirmed pursuit and reconciles cards and lists on refresh",async()=>{
  const snapshot=initial();
  const fetcher=vi.fn(async(_url:string,opts?:RequestInit)=>{
   if(opts?.method==="POST"){
    const body=JSON.parse(String(opts.body));const run="APP-test";
    snapshot.activity.push([body.id,body.expectedVersion,"APP:"+body.action,run]);
    return Response.json({ok:true,run});
   }
   return Response.json(snapshot);
  });
  vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);
  await screen.findByText("Connected");
  const card=screen.getByRole("article",{name:"Review City of Alpharetta"});
  expect(within(card).getByText("$125K (published)")).toBeTruthy();
  expect(within(card).getByText("1/7/27 7:00 AM PT")).toBeTruthy();
  fireEvent.click(within(card).getByRole("button",{name:"Pursue"}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledWith("/api/registry/decision",expect.anything()));
  await waitFor(()=>expect(within(document.getElementById("active-opportunities")!).getByText("City of Alpharetta")).toBeTruthy());
  expect(within(document.getElementById("awaiting-decision")!).queryByText("City of Alpharetta")).toBeNull();
  expect(screen.getByRole("button",{name:/Active opportunities 1/})).toBeTruthy();
  expect(screen.getByRole("button",{name:/Awaiting your decision 1/})).toBeTruthy();
 });
 it("retains a failed decision in the queue and surfaces the server error",async()=>{
  vi.stubGlobal("fetch",vi.fn(async(_url:string,opts?:RequestInit)=>opts?.method==="POST"?Response.json({error:"Writer busy"},{status:423}):Response.json(initial())));
  render(<RfpWorkspace/>);
  const card=await screen.findByRole("article",{name:"Review City of Alpharetta"});
  fireEvent.click(within(card).getByRole("button",{name:"Pursue"}));
  await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("Writer busy"));
  expect(within(document.getElementById("awaiting-decision")!).getByText("City of Alpharetta")).toBeTruthy();
 });
 it("shows source-supported scope, hides system notes and links the specific opportunity",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(initial())));
  render(<RfpWorkspace/>);
  const card=await screen.findByRole("article",{name:"Review City of Alpharetta"});
  const details=within(card).getByText("Opportunity synopsis").closest("details")!;
  details.open=true;fireEvent(details,new Event("toggle"));
  expect(within(card).queryByText("Internal system note")).toBeNull();
  expect(within(card).getByText(/Alpharetta seeks a consulting partner/)).toBeTruthy();
  const link=within(card).getByRole("link",{name:"Open Team Builder"}) as HTMLAnchorElement;
  expect(new URL(link.href).searchParams.get("opportunity")).toBe("RFP-ALPHA");
  expect(scopeDetail({issuer:"Other",scope:"Research; interviews"} as Opportunity).components).toEqual(["Research","interviews"]);
  expect(latestManualNote([["header"],["RFP-ALPHA",1,noteEvent({text:"Review this"}),"NOTE-test"]],"RFP-ALPHA")?.note.text).toBe("Review this");
 });
});
