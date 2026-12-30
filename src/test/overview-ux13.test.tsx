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
 it("shows only the three KPI cards followed by the urgent agenda; deadlines are ordered and include current decisions",async()=>{
  await load();
  expect(document.querySelectorAll(".rfp-dashboard-card")).toHaveLength(3);
  expect(document.querySelector(".rfp-dashboard-card")!.compareDocumentPosition(due())&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for(const title of ["Budget Intelligence","Pipeline composition","Published ceilings","Awaiting your decision","In pursuit"])expect(screen.queryByRole("heading",{name:title})).toBeNull();
  const summaries=within(due()).getAllByRole("article").map(s=>s.textContent);
  expect(summaries).toHaveLength(2);
  expect(summaries[0]).toContain("Same issuer");expect(summaries[0]).not.toContain("Awaiting your decision");
  expect(summaries[1]).toContain("Pursued issuer");expect(summaries[1]).toContain("Pursue");
  expect(due().querySelectorAll("[data-urgency=urgent]")).toHaveLength(1);
  expect(due().querySelectorAll("[data-urgency=soon]")).toHaveLength(1);
  // The old pilot price calculator and research brief must not render even
  // after the upcoming deadline record is expanded.
  const entry=within(due()).getByRole("article",{name:"Review Same issuer"});
  const synopsis=entry.querySelector("details")!;
  fireEvent.click(synopsis.querySelector("summary")!);
  expect(synopsis.open).toBe(true);
  expect(within(entry).queryByText(/Budget intelligence/i)).toBeNull();
  expect(within(entry).queryByText(/Illustrative labor pricing calculator/i)).toBeNull();
  expect(within(entry).queryByText(/Open manual research brief/i)).toBeNull();
  expect(within(entry).getByText(/\$25K \(published\)/)).toBeTruthy();
  expect(within(entry).queryByRole("button",{name:"Open Same issuer in Opportunities"})).toBeNull();
  await waitFor(()=>expect(within(entry).getByRole("region",{name:"Project team"})).toBeVisible());
  expect(within(entry).getByRole("link",{name:"Open Team Builder"})).toBeVisible();
  expect(within(entry).getByText("Suggested roles and responsibilities")).toBeTruthy();
 });
 it("remembers collapsed sections, and the agenda remains independently collapsible",async()=>{
  const ui=await load();const toggle=()=>within(due()).getByRole("button",{name:"Due within 7 days"});
  expect(toggle()).toHaveAttribute("aria-expanded","true");fireEvent.click(toggle());
  expect(toggle()).toHaveAttribute("aria-expanded","false");
  expect(document.getElementById("due-soon-content")).not.toBeVisible();
  nav("Archive");nav("Overview");expect(toggle()).toHaveAttribute("aria-expanded","false");
  ui.unmount();await load();await waitFor(()=>expect(toggle()).toHaveAttribute("aria-expanded","false"));
  fireEvent.click(toggle());expect(toggle()).toHaveAttribute("aria-expanded","true");
 });
 it("opens exact total opportunities including archive; cards reopen collapsed destination and preserve evidence",async()=>{
  const {fetcher}=await load();nav("Opportunities");
  fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
  fireEvent.click(screen.getByRole("button",{name:"Opportunity records"}));
  expect(document.getElementById("records-Opportunities-content")).not.toBeVisible();
  nav("Overview");fireEvent.click(screen.getByRole("button",{name:"Total opportunities 4"}));
  expect(screen.getByRole("heading",{level:1,name:"All opportunities"})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Opportunity records"})).toHaveAttribute("aria-expanded","true");
  expect(screen.getByText("4 matching records")).toBeTruthy();
  expect(within(screen.getByRole("table")).getByText("Pursued issuer")).toBeTruthy();
  expect(within(screen.getByRole("table")).getByText("Expired issuer")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("shows every due record without the pending queue’s five-card cap",async()=>{
  const snapshot=fixture();
  for(let i=0;i<6;i++)snapshot.opportunities.push(row("EXTRA-"+i,"Extra "+i,date(7),5000,"ceiling 5000"));
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(snapshot)));
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  expect(within(due()).getAllByRole("article")).toHaveLength(8);
  expect(screen.queryByRole("button",{name:"Due within 7 days 8"})).toBeNull();
  expect(within(due()).queryByRole("button",{name:/Show all .* opportunities/})).toBeNull();
 });
 it("renders identical full opportunity cards in the dashboard and Opportunities, including pursuits",async()=>{
  const {fetcher}=await load();
  const cards=()=>within(due()).getAllByRole("article");
  expect(cards()).toHaveLength(2);
  const pending=cards()[0]!, pursued=cards()[1]!;
  const pendingHtml=pending.innerHTML, pursuedHtml=pursued.innerHTML;
  expect(within(pending).getByRole("link",{name:"View RFP"})).toHaveAttribute("href","https://example.org/P");
  expect(within(pursued).getByRole("combobox",{name:"Move to Pursued issuer"})).toBeDisabled();
  expect(within(due()).queryByRole("article",{name:"Review Expired issuer"})).toBeNull();
  nav("Opportunities");
  expect(within(document.getElementById("awaiting-decision")!).getAllByRole("article")[0]!.innerHTML).toBe(pendingHtml);
  expect(within(document.getElementById("active-opportunities")!).getByRole("article",{name:"Review Pursued issuer"}).innerHTML).toBe(pursuedHtml);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
