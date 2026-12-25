import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";
const date=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const row=(id:string,issuer:string,due:string,budget:number,basis:string)=>[id,issuer,"Strategic planning","RFP",due,budget,basis,"Research","","https://example.org/"+id,1];
const fixture=()=>({retrievedAt:new Date().toISOString(),writable:false,writerMode:"intelligence",integrityIssues:[],opportunities:[header,
 row("P","Same issuer",date(1),25000,"ceiling 25000"),
 row("P2","Same issuer",date(12),30000,"ceiling 30000"),
 row("A","Pursued issuer",date(5),20000,"range USD 15000–20000"),
 row("Z","Expired issuer",date(-10),100000,"ceiling 100000")],
 qualification:[],runs:[],sources:[],evidence:[],activity:[["ID","Version","Event","Run"],["A",1,"APP:Pursue","APP-1"]]});
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});
async function load(){const fetcher=vi.fn().mockResolvedValue(Response.json(fixture()));vi.stubGlobal("fetch",fetcher);const ui=render(<RfpWorkspace/>);await screen.findByText("Connected");return {fetcher,...ui};}
const nav=(name:string)=>fireEvent.click(within(screen.getByRole("navigation",{name:"Workspace"})).getByRole("button",{name}));
const due=()=>document.getElementById("due-soon")!;
describe("UX-13 Overview command center",()=>{
 it("shows only the six KPI cards followed by the urgent agenda; deadlines are ordered and include current decisions",async()=>{
  await load();
  expect(document.querySelectorAll(".rfp-dashboard-card")).toHaveLength(6);
  expect(document.querySelector(".rfp-dashboard-card")!.compareDocumentPosition(due())&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for(const title of ["Budget Intelligence","Pipeline composition","Published ceilings","Awaiting your decision","In pursuit"])expect(screen.queryByRole("heading",{name:title})).toBeNull();
  const summaries=Array.from(due().querySelectorAll("summary")).map(s=>s.textContent);
  expect(summaries).toHaveLength(2);
  expect(summaries[0]).toContain("Same issuer");expect(summaries[0]).toContain("Awaiting your decision");
  expect(summaries[1]).toContain("Pursued issuer");expect(summaries[1]).toContain("In pursuit");
  expect(due().querySelectorAll("[data-urgency=urgent]")).toHaveLength(1);
  expect(due().querySelectorAll("[data-urgency=soon]")).toHaveLength(1);
  // The old pilot price calculator and research brief must not render even
  // after the upcoming deadline record is expanded.
  const entry=due().querySelector("details")!;
  fireEvent.click(entry.querySelector("summary")!);
  expect(entry.open).toBe(true);
  expect(within(entry).queryByText(/Budget intelligence/i)).toBeNull();
  expect(within(entry).queryByText(/Illustrative labor pricing calculator/i)).toBeNull();
  expect(within(entry).queryByText(/Open manual research brief/i)).toBeNull();
  expect(within(entry).getByText(/\$25K \(published\)/)).toBeTruthy();
  expect(within(entry).getByRole("button",{name:"Open Same issuer in Opportunities"})).toBeTruthy();
 });
 it("remembers collapsed sections, and the deadline KPI reopens and focuses the agenda",async()=>{
  const ui=await load();const toggle=()=>within(due()).getByRole("button",{name:"Due within 7 days"});
  expect(toggle()).toHaveAttribute("aria-expanded","true");fireEvent.click(toggle());
  expect(toggle()).toHaveAttribute("aria-expanded","false");
  expect(document.getElementById("due-soon-content")).not.toBeVisible();
  nav("Archive");nav("Overview");expect(toggle()).toHaveAttribute("aria-expanded","false");
  ui.unmount();await load();await waitFor(()=>expect(toggle()).toHaveAttribute("aria-expanded","false"));
  fireEvent.click(screen.getByRole("button",{name:"Due within 7 days 2"}));expect(toggle()).toHaveAttribute("aria-expanded","true");expect(document.activeElement).toBe(due());
 });
 it("opens only exact comparable ceilings; cards reopen collapsed destination and preserve original evidence",async()=>{
  const {fetcher}=await load();nav("Opportunities");
  fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
  fireEvent.click(screen.getByRole("button",{name:"Opportunity records"}));
  expect(document.getElementById("records-Opportunities-content")).not.toBeVisible();
  nav("Overview");fireEvent.click(screen.getByRole("button",{name:"Published ceilings $55K"}));
  expect(screen.getByRole("heading",{level:1,name:"Published ceilings"})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Opportunity records"})).toHaveAttribute("aria-expanded","true");
  expect(screen.getByText("2 matching records")).toBeTruthy();
  expect(within(screen.getByRole("table")).queryByText("Pursued issuer")).toBeNull();
  expect(within(screen.getByRole("table")).queryByText("Expired issuer")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("opens the exact deadline record even when issuer names repeat, routing pursuit to Pursuit",async()=>{
  const {fetcher}=await load();
  const open=(issuer:string,target:string)=>{const detail=Array.from(due().querySelectorAll("details")).find(d=>d.querySelector("summary")?.textContent?.includes(issuer))!;fireEvent.click(detail.querySelector("summary")!);fireEvent.click(within(detail).getByRole("button",{name:"Open "+issuer+" in "+target}));};
  open("Same issuer","Opportunities");
  expect(screen.getByText("1 matching records")).toBeTruthy();
  expect(document.querySelector<HTMLDetailsElement>('[data-opportunity-details="P"]')?.open).toBe(true);
  expect(document.querySelector('[data-opportunity-details="P2"]')).toBeNull();
  nav("Overview");open("Pursued issuer","Pursuit");
  expect(screen.getByRole("heading",{name:"Pursuit",level:1})).toBeTruthy();
  expect(document.querySelector<HTMLDetailsElement>('[data-opportunity-details="A"]')?.open).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
