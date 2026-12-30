import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { budgetEvent, compactBudget, displayReviewDeadline, latestManualNote, noteEvent, scopeDetail } from "@/lib/opportunity-review";
import { timeframeEvent } from "@/lib/timeframe-report";
import type { Opportunity } from "@/lib/registry-model";
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear();});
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
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  const card=screen.getByRole("article",{name:"Review City of Alpharetta"});
  expect(within(card).getByText("$125K (published)")).toBeTruthy();
  expect(within(card).getByText("1/7/27 7:00 AM PT")).toBeTruthy();
  fireEvent.click(within(card).getByRole("button",{name:"Pursue"}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledWith("/api/registry/decision",expect.anything()));
  await waitFor(()=>expect(within(document.getElementById("awaiting-decision")!).queryByText("City of Alpharetta")).toBeNull());
  fireEvent.click(screen.getByRole("button",{name:"Overview"}));
  expect(screen.getByRole("button",{name:/In pursuit 1/})).toBeTruthy();
  expect(screen.getByRole("button",{name:/Awaiting your decision 1/})).toBeTruthy();
 });
 it("keeps a confirmed manual budget across Pursue, refresh, Restore and Team Builder",async()=>{
  const snapshot=initial();
  const fetcher=vi.fn(async(_url:string,opts?:RequestInit)=>{
   if(opts?.method==="POST"){
    const body=JSON.parse(String(opts.body));
    const isBudget=body.action==="Budget",run=(isBudget?"BUDGET-":"APP-")+body.requestId;
    snapshot.activity.push([body.id,body.expectedVersion,isBudget?budgetEvent(body.budgetReport):"APP:"+body.action,run]);
    return Response.json({ok:true,run});
   }
   return Response.json(snapshot);
  });
  vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  const card=()=>screen.getByRole("article",{name:"Review City of Alpharetta"});
  fireEvent.click(within(card()).getByRole("button",{name:"Edit budget"}));
  fireEvent.change(within(card()).getByLabelText("Reported budget (USD)"),{target:{value:"150000"}});
  fireEvent.change(within(card()).getByLabelText("Source or conversation note"),{target:{value:"Planning estimate"}});
  fireEvent.click(within(card()).getByRole("button",{name:"Save budget"}));
  await waitFor(()=>expect(within(card()).getByText("$150K (reported)")).toBeTruthy());
  await waitFor(()=>expect(within(card()).getByRole("button",{name:"Pursue"})).toBeEnabled());
  expect(within(card()).queryByText(/Issuer budget:/)).toBeNull();
  fireEvent.click(within(card()).getByRole("button",{name:"Pursue"}));
  await waitFor(()=>expect(within(document.getElementById("awaiting-decision")!).queryByText("City of Alpharetta")).toBeNull());
  fireEvent.click(screen.getByRole("button",{name:"Pursuit"}));
  const row=()=>within(screen.getByRole("table")).getByText("City of Alpharetta").closest("tr")!;
  await waitFor(()=>expect(within(row()).getByText("$150K (reported)")).toBeTruthy());
  fireEvent.click(within(row()).getByText("City of Alpharetta"));
  const href=within(row()).getByRole("link",{name:"Open Team Builder"}).getAttribute("href")!;
  expect(JSON.parse(new URLSearchParams(new URL(href).hash.slice(1)).get("context")!).snapshot.budget).toBe("$150K (reported)");
  await waitFor(()=>expect(within(row()).getByRole("combobox",{name:"Move to City of Alpharetta"})).toBeEnabled());
  fireEvent.change(within(row()).getByRole("combobox",{name:"Move to City of Alpharetta"}),{target:{value:"Restore"}});
  await waitFor(()=>expect(snapshot.activity.some(r=>r[2]==="APP:Restore")).toBe(true));
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  await waitFor(()=>expect(within(card()).getByText("$150K (reported)")).toBeTruthy());
  expect(snapshot.opportunities[1]![5]).toBe(125000);
  expect(snapshot.activity.filter(r=>String(r[3]).startsWith("BUDGET-"))).toHaveLength(1);
 });
 it("hides action controls in Pursuit while preserving opportunity review controls elsewhere",async()=>{
  const snapshot={...initial(),shareEnabled:true};
  snapshot.activity.push(["RFP-ALPHA",1,"APP:Pursue","APP-one"]);
  const fetcher=vi.fn().mockResolvedValue(Response.json(snapshot));
  vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
  const checkPursuit=()=>{
   const table=screen.getByRole("table");
   expect(within(table).getByText("City of Alpharetta")).toBeTruthy();
   expect(within(table).getByTestId("decision-cell").textContent).toBe("Pursue");
   expect(within(table).queryByRole("columnheader",{name:"Actions"})).toBeNull();
   for(const name of [/^Share /,"Pursue","Auto-Pursue","Decline","Archive"]){
    expect(within(table).queryByRole("button",{name})).toBeNull();
   }
   expect(within(table).queryByText("Example Beta")).toBeNull();
  };
  click(/^Pursuit$/);checkPursuit();
  click(/^Overview$/);click(/In pursuit 1/);checkPursuit();
  click(/^Opportunities$/);click("Show all opportunities and advanced fields");
  const table=screen.getByRole("table");
  expect(within(table).getByRole("columnheader",{name:"Actions"})).toBeTruthy();
  const pending=within(table).getByText("Example Beta").closest("tr")!;
  for(const name of ["Share Example Beta","Pursue","Archive"]){
   expect(within(pending).getByRole("button",{name})).toBeTruthy();
  }
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("renders Pursuit as a concise proposal workspace with working budgets, separate timeframe and safe RFP links",async()=>{
  const snapshot=initial();
  snapshot.opportunities.push(
   ["RFP-RANGE","Range issuer","Engagement planning","RFP","2099-01-01",18000,"range USD 15000–18000","Research","Ingestion diagnostic","https://example.org/range",1],
   ["RFP-UNKNOWN","Unknown issuer","Governance review","RFP","2099-01-01","","Unknown","Research","Internal trace","javascript:alert(1)",1],
   ["RFP-FIXED","Fixed issuer","Planning","RFP","2099-01-01",25000,"fixed","Research","","https://example.org/fixed",1]);
  snapshot.activity.push(["RFP-ALPHA",1,"APP:Pursue","APP-one"],["RFP-RANGE",1,"APP:Pursue","APP-range"],["RFP-UNKNOWN",1,"APP:Pursue","APP-unknown"],["RFP-FIXED",1,"APP:Pursue","APP-fixed"],["RFP-UNKNOWN",1,'Budget report:{"amount":99999,"note":"Internal estimate"}',"BUDGET-test"],["RFP-RANGE",1,noteEvent({text:"Confirm local workshops"}),"NOTE-test"]);
  const fetcher=vi.fn().mockResolvedValue(Response.json(snapshot));vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:"Pursuit"}));
  const table=screen.getByRole("table");
  expect(within(table).getAllByRole("columnheader").map(x=>x.textContent)).toEqual(["Opportunity","Deadline (PT)","Budget","Project timeframe","Decision"]);
  const row=(name:string)=>within(table).getByText(name).closest("tr")!;
  expect(within(row("City of Alpharetta")).getByText("$125K (published)")).toBeTruthy();
  expect(within(row("Fixed issuer")).getByText("$25K (published)")).toBeTruthy();
  const rangeRow=row("Range issuer");
  expect(within(rangeRow).getByText("$15K–$18K (published range)")).toBeTruthy();
  fireEvent.click(within(rangeRow).getByText("Range issuer"));
  expect(within(rangeRow.nextElementSibling as HTMLElement).getByText("Engagement planning")).toBeTruthy();
  expect(within(rangeRow.nextElementSibling as HTMLElement).getByText("Confirm local workshops")).toBeTruthy();
  expect(within(rangeRow.nextElementSibling as HTMLElement).queryByText("Ingestion diagnostic")).toBeNull();
  const link=within(rangeRow).getByRole("link",{name:"View RFP"});
  expect(link.getAttribute("href")).toBe("https://example.org/range");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  expect(within(rangeRow).getByRole("combobox",{name:"Move to Range issuer"})).toBeEnabled();
  expect(within(row("Unknown issuer")).getByText("$100K (reported)")).toBeTruthy();
  expect(within(row("Unknown issuer")).queryByText(/Issuer budget:/)).toBeNull();
  expect(within(row("Unknown issuer")).getByText("RFP link unavailable")).toBeTruthy();
  expect(within(row("Unknown issuer")).queryByRole("link",{name:"View RFP"})).toBeNull();
  fireEvent.change(screen.getByRole("combobox",{name:"Sort opportunities"}),{target:{value:"Budget"}});
  expect(within(table).getAllByRole("row").slice(1).filter(r=>!r.hasAttribute("data-opportunity-detail-row")).map(r=>r.querySelector("summary")?.textContent)).toEqual(["City of Alpharetta","Unknown issuer","Fixed issuer","Range issuer"]);

  expect(within(table).queryByTestId("legacy-milestone")).toBeNull();
  expect(within(table).queryByText(/Budget intelligence/i)).toBeNull();
  expect(screen.queryByRole("combobox",{name:"Filter status"})).toBeNull();
  expect(screen.queryByText(/Writer mode:/)).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
  expect(within(screen.getByRole("table")).getAllByTestId("legacy-milestone").length).toBeGreaterThan(0);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("keeps separate editable budget, timeframe and existing manual notes across pursuit and advanced records",async()=>{
  const snapshot=initial();
  snapshot.activity.push(["RFP-ALPHA",1,"APP:Pursue","APP-one"],["RFP-ALPHA",1,noteEvent({text:"Existing note"}),"NOTE-initial"]);
  const writes:Record<string,unknown>[]=[];
  const fetcher=vi.fn(async(_url:string,opts?:RequestInit)=>{
   if(opts?.method==="POST"){
    const body=JSON.parse(String(opts.body));writes.push(body);
    const run=body.action.toUpperCase()+"-"+writes.length;
    const event=body.action==="Budget"?budgetEvent(body.budgetReport):body.action==="Note"?noteEvent(body.manualNote):timeframeEvent(body.timeframeReport);
    snapshot.activity.push([body.id,body.expectedVersion,event,run]);
    return Response.json({ok:true,run});
   }
   return Response.json(snapshot);
  });
  vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:"Pursuit"}));
  const row=()=>within(screen.getByRole("table")).getByText("City of Alpharetta").closest("tr")!;
  fireEvent.click(within(row()).getByText("City of Alpharetta"));
  expect(within(row().nextElementSibling as HTMLElement).getByRole("heading",{name:"Notes"})).toBeTruthy();
  expect(within(row().nextElementSibling as HTMLElement).queryByText("Internal system note")).toBeNull();
  expect(within(row().nextElementSibling as HTMLElement).queryByText(/Budget guidance|Recommended team only|Key considerations|Full recorded scope/i)).toBeNull();
  expect(within(row()).getByRole("region",{name:"Project team"})).toBeVisible();
  expect(within(row()).getByText(/Darian Rodriguez Heyman \(suggested\)/)).toBeVisible();
  expect(within(row()).getByRole("button",{name:"Edit budget"}).closest("td")).not.toBe(within(row()).getByRole("button",{name:"Edit timeframe"}).closest("td"));
  fireEvent.click(within(row()).getByRole("button",{name:"Edit notes"}));
  fireEvent.change(within(row()).getByLabelText("Opportunity notes"),{target:{value:"Confirm workshops"}});
  fireEvent.click(within(row()).getByRole("button",{name:"Save notes"}));
  await waitFor(()=>expect(within(row().nextElementSibling as HTMLElement).getByText("Confirm workshops")).toBeTruthy());
  await waitFor(()=>expect(within(row()).getByRole("button",{name:"Edit notes"})).toBeEnabled());
  fireEvent.click(within(row()).getByRole("button",{name:"Edit timeframe"}));
  fireEvent.change(within(row()).getByLabelText("Project timeframe"),{target:{value:"February–July 2027"}});
  fireEvent.click(within(row()).getByRole("button",{name:"Save timeframe"}));
  await waitFor(()=>expect(within(row()).getByText(/^February–July 2027/)).toBeTruthy());
  await waitFor(()=>expect(within(row()).getByRole("button",{name:"Edit budget"})).toBeEnabled());
  fireEvent.click(within(row()).getByRole("button",{name:"Edit budget"}));
  expect(within(row()).getByText(/Issuer budget: \$125K/)).toBeTruthy();
  fireEvent.change(within(row()).getByLabelText("Reported budget (USD)"),{target:{value:"140000"}});
  fireEvent.change(within(row()).getByLabelText("Source or conversation note"),{target:{value:"Reviewer estimate"}});
  fireEvent.click(within(row()).getByRole("button",{name:"Save budget"}));
  await waitFor(()=>expect(within(row()).getByText("$140K (reported)")).toBeTruthy());
  await waitFor(()=>expect(within(row()).getByRole("button",{name:"Edit notes"})).toBeEnabled());
  expect(writes.map(w=>w["action"])).toEqual(["Note","Timeframe","Budget"]);
  expect(writes.every(w=>w["id"]==="RFP-ALPHA"&&w["expectedVersion"]===1&&w["expectedDecisionRun"]==="APP-one")).toBe(true);
  expect(writes[0]?.["expectedNoteRun"]).toBe("NOTE-initial");expect(writes[1]?.["expectedTimeframeRun"]).toBeNull();expect(writes[2]?.["expectedBudgetRun"]).toBeNull();
  expect(snapshot.opportunities[1]![5]).toBe(125000);
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
  fireEvent.click(within(row()).getByText("City of Alpharetta"));
  expect(within(row().nextElementSibling as HTMLElement).getByText("Confirm workshops")).toBeTruthy();
  expect(within(row()).getByText("$140K (reported)")).toBeTruthy();
  expect(within(row()).getByText(/^February–July 2027/)).toBeTruthy();
  fireEvent.click(within(row()).getByRole("button",{name:"Edit notes"}));
  fireEvent.click(within(row()).getByRole("button",{name:"Cancel"}));
  expect(writes).toHaveLength(3);
 });
 it("reuses the same visible Team Builder handoff and role suggestions in Pursuit and Opportunities",async()=>{
  const snapshot=initial();
  snapshot.activity.push(["RFP-ALPHA",1,"APP:Pursue","APP-one"]);
  snapshot.opportunities[1]![2]="AI strategy and governance; stakeholder workshops";
  const fetcher=vi.fn().mockResolvedValue(Response.json(snapshot));
  vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:/^Total opportunities/}));
  const overview=within(screen.getByRole("table")).getByText("City of Alpharetta").closest("tr")!;
  fireEvent.click(within(overview).getByText("City of Alpharetta"));
  const original=within(overview).getByRole("link",{name:"Open Team Builder"});
  const originalHref=original.getAttribute("href");
  const originalTeam=within(overview).getByRole("region",{name:"Project team"});
  const originalRoles=Array.from(originalTeam.querySelectorAll('ul[aria-label="Suggested role responsibilities"] li')).map(x=>x.textContent);
  expect(originalRoles.length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button",{name:/^Pursuit$/}));
  const table=screen.getByRole("table");
  const alpha=within(table).getByText("City of Alpharetta").closest("tr")!;
  const expansion=alpha.querySelector("details")!;
  expect(expansion.open).toBe(false);
  fireEvent.click(within(alpha).getByText("City of Alpharetta"));
  expect(expansion.open).toBe(true);
  const detailRow=alpha.nextElementSibling as HTMLTableRowElement;
  expect(detailRow.hidden).toBe(false);
  expect(detailRow.cells[0]?.colSpan).toBe(5);
  expect(within(detailRow).getByRole("heading",{name:"Scope summary"})).toBeVisible();
  expect(within(alpha).getByRole("heading",{name:"Project team"})).toBeVisible();
  const next=within(alpha).getByRole("link",{name:"Open Team Builder"});
  expect(next.getAttribute("href")).toBe(originalHref);
  const url=new URL(next.getAttribute("href")!);
  expect(url.origin).toBe("https://hph-command-hub.vercel.app");
  expect(url.pathname).toBe("/consultants/consultants.html");
  expect(url.searchParams.get("opportunity")).toBe("RFP-ALPHA");
  const context=JSON.parse(new URLSearchParams(url.hash.slice(1)).get("context")!);
  expect(context).toMatchObject({id:"RFP-ALPHA",issuer:"City of Alpharetta",version:3,snapshot:{deadline:"1/7/27 7:00 AM PT",disposition:"Active opportunities"}});
  expect(context.roles.map((r:{label:string;duties:string})=>r.label+" · "+r.duties)).toEqual(originalRoles);
  const pursuitSection=within(alpha).getByRole("region",{name:"Project team"});
  expect(Array.from(pursuitSection.querySelectorAll('ul[aria-label="Suggested role responsibilities"] li')).map(x=>x.textContent)).toEqual(originalRoles);
  expect(within(alpha).getByRole("link",{name:"View RFP"})).toBeTruthy();
  expect(within(alpha).getByRole("combobox",{name:"Move to City of Alpharetta"})).toBeEnabled();
  expect(within(table).queryByTestId("legacy-milestone")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("uses scoped sticky sections and one semantic sticky table across workspace views",async()=>{
  const snapshot={...initial(),shareEnabled:true,sources:[["Source","Status"],["Example","Active"]],runs:[["Run","Status"],["run-1","Complete"]]};
  snapshot.activity.push(["RFP-ALPHA",1,"APP:Pursue","APP-one"]);
  const fetcher=vi.fn().mockResolvedValue(Response.json(snapshot));vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace operatorMode/>);await screen.findByText("Connected");
  const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
  const sticky=(name:string)=>expect(screen.getByRole("heading",{name}).classList.contains("rfp-sticky-section-heading")).toBe(true);
  const checkTable=()=>{
   const table=screen.getByRole("table");
   expect(table.closest(".rfp-sticky-table")).toBeTruthy();
   expect(table.querySelector("thead")).toBeTruthy();
   expect(table.closest(".rfp-sticky-table")?.querySelector(".rfp-sticky-table-mirror")?.getAttribute("aria-hidden")).toBe("true");
  };
  sticky("Due within 7 days");
  for(const name of ["Awaiting your decision","In pursuit","Budget Intelligence","Pipeline composition","Published ceilings"])expect(screen.queryByRole("heading",{name})).toBeNull();
  expect(screen.getByRole("navigation",{name:"Workspace"}).parentElement?.classList.contains("rfp-sticky-workspace")).toBe(true);
  click(/^Pursuit$/);checkTable();
  expect(screen.queryByRole("columnheader",{name:"Actions"})).toBeNull();
  click(/^Archive$/);checkTable();
  click(/^Opportunities$/);sticky("Awaiting your decision");
  click("Show all opportunities and advanced fields");checkTable();
  expect(screen.getByRole("columnheader",{name:"Actions"})).toBeTruthy();
  click("Calendar");
  expect(screen.getByRole("table",{name:/submission calendar/})).toBeTruthy();
  expect(screen.getByRole("button",{name:"List"})).toBeTruthy();
  expect(screen.getByText("Deadline diagnostics").closest("details")?.open).toBe(false);
  for(const view of ["Verification","Market intelligence","Qualification","Activity"]){
   click(view);checkTable();
  }
  click("Sources");
  expect(screen.getAllByRole("table")).toHaveLength(2);
  expect(screen.getAllByRole("table").every(t=>t.closest(".rfp-sticky-table"))).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("retains a failed decision in the queue and surfaces the server error",async()=>{
  vi.stubGlobal("fetch",vi.fn(async(_url:string,opts?:RequestInit)=>opts?.method==="POST"?Response.json({error:"Writer busy"},{status:423}):Response.json(initial())));
  render(<RfpWorkspace/>);
  await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  const card=await screen.findByRole("article",{name:"Review City of Alpharetta"});
  fireEvent.click(within(card).getByRole("button",{name:"Pursue"}));
  await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("Writer busy"));
  expect(within(document.getElementById("awaiting-decision")!).getByText("City of Alpharetta")).toBeTruthy();
 });
 it("shows source-supported scope, hides system notes and links the specific opportunity",async()=>{
  const snapshot=initial();snapshot.opportunities[1]![0]="RFP-ALPHARETTA-27-104";
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(snapshot)));
  render(<RfpWorkspace/>);
  await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  const card=await screen.findByRole("article",{name:"Review City of Alpharetta"});
  const details=within(card).getByText("Opportunity synopsis").closest("details")!;
  details.open=true;fireEvent(details,new Event("toggle"));
  expect(within(card).queryByText("Internal system note")).toBeNull();
  expect(within(card).getAllByText(/Alpharetta seeks a consulting partner/).length).toBeGreaterThan(0);
  const link=within(card).getByRole("link",{name:"Open Team Builder"}) as HTMLAnchorElement;
  expect(new URL(link.href).searchParams.get("opportunity")).toBe("RFP-ALPHARETTA-27-104");
  expect(scopeDetail({issuer:"Other",scope:"Research; interviews"} as Opportunity).components).toEqual(["Research","interviews"]);
  expect(latestManualNote([["header"],["RFP-ALPHA",1,noteEvent({text:"Review this"}),"NOTE-test"]],"RFP-ALPHA")?.note.text).toBe("Review this");
 });
 it("opens all three overview metrics and archive navigation with exact unfiltered record sets, including archives and verification",async()=>{
  const snapshot=initial();
  const row=(id:string,state="Research",deadline="2099-01-07",type="RFP")=>[id,"Issuer "+id,"Scope",type,deadline,"","Unknown",state,"","https://example.org/"+id,1];
  snapshot.opportunities=[headers,row("Pursuit-one"),row("Pursuit-verifying","Verifying","Unknown"),row("Pursuit-legacy","Shortlisted"),
   ...Array.from({length:47},(_,i)=>row("Pending-"+i,i===0?"Verifying":"Research",i===0?"Unknown":"2099-01-07")),
   ...Array.from({length:12},(_,i)=>row("Archive-manual-"+i)),
   ...Array.from({length:13},(_,i)=>row("Archive-expired-"+i,"Research","2020-01-01"))];
  snapshot.activity.push(["Pursuit-one",1,"APP:Pursue","APP-one"],["Pursuit-verifying",1,"APP:Shortlist","APP-two"],
   ...Array.from({length:12},(_,i)=>["Archive-manual-"+i,1,"APP:Archive","APP-"+i]));
  const fetcher=vi.fn().mockResolvedValue(Response.json(snapshot));vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  const click=(label:RegExp)=>fireEvent.click(screen.getByRole("button",{name:label}));
  const table=()=>screen.getByRole("table");
  const nav=()=>click(/^Overview$/);
  click(/Total opportunities 75/);
  expect(screen.getByRole("heading",{name:"All opportunities",level:1})).toBeTruthy();
  expect(screen.getByText("75 matching records")).toBeTruthy();
  expect(within(table()).getAllByRole("row")).toHaveLength(76);
  expect(within(table()).getByText("Issuer Archive-expired-0")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox",{name:"Search opportunities"}),{target:{value:"no-match"}});
  expect(screen.getByText("0 matching records")).toBeTruthy();
  nav();click(/Awaiting your decision 47/);
  expect(screen.getByRole("heading",{name:"Awaiting your decision",level:1})).toBeTruthy();
  expect(screen.getByText("47 matching records")).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Show all 47 opportunities"}));
  expect(screen.getAllByRole("article")).toHaveLength(47);
  expect(screen.getByRole("article",{name:"Review Issuer Pending-0"})).toBeTruthy();
  expect(screen.queryByRole("article",{name:"Review Issuer Pursuit-one"})).toBeNull();
  nav();click(/In pursuit 3/);
  expect(screen.getByText("3 matching records")).toBeTruthy();
  expect(within(table()).getByText("Issuer Pursuit-verifying")).toBeTruthy();
  expect(within(table()).getByText("Issuer Pursuit-legacy")).toBeTruthy();
  nav();click(/^Archive$/);
  expect(screen.getByText("25 matching records")).toBeTruthy();
  expect(within(table()).getAllByRole("row")).toHaveLength(26);
  expect(within(table()).getByText("Issuer Archive-manual-0")).toBeTruthy();
  expect(within(table()).getByText("Issuer Archive-expired-0")).toBeTruthy();
  nav();click(/^Opportunities$/);
  expect(screen.getByRole("button",{name:"Show all opportunities and advanced fields"})).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(1);
 },20000);
});




describe("project team dashboard",()=>{
 it("shows proposed roles before any bridge request, exact saved assignments after explicit load, and labels failed reload",async()=>{
  const snapshot=initial();
  const response={opportunityId:"RFP-ALPHA",workspaceId:"workspace-a",revision:2,signature:"test-signature",commercialAvailable:false,directory:[{id:"d",name:"Darian Rodriguez Heyman"},{id:"c",name:"Recorded Consultant"}],roles:[{key:"principal",label:"Principal",duties:"Leadership",person:"d",assignedName:"Darian Rodriguez Heyman",response:"pending",principal:true,ranked:[],choices:["d"]},{key:"delivery",label:"Delivery",duties:"Delivery",person:"c",assignedName:"Recorded Consultant",response:"pending",principal:false,ranked:[],choices:["c"]},{key:"support",label:"Support",duties:"Support",person:"",assignedName:"",response:"",principal:false,ranked:[],choices:[]}]};
  let fail=false;
  const fetcher=vi.fn(async(url:string)=>url==="/api/registry/team"?fail?Response.json({error:"Unavailable"},{status:503}):Response.json(response):Response.json(snapshot));
  vi.stubGlobal("fetch",fetcher);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  const card=screen.getByRole("article",{name:"Review City of Alpharetta"});
  const team=within(card).getByRole("region",{name:"Project team"});
  expect(within(team).getByText("Suggested team · saved assignments not loaded")).toBeTruthy();
  expect(within(team).getByText(/Darian Rodriguez Heyman \(suggested\)/)).toBeTruthy();
  expect(fetcher.mock.calls.filter(([url])=>url==="/api/registry/team")).toHaveLength(0);
  fireEvent.click(within(team).getByRole("button",{name:"Load team recommendations"}));
  await within(team).findByText("Saved team · revision 2");
  expect(within(within(team).getByRole("list",{name:"Project team assignments"})).getByText(/Recorded Consultant/)).toBeTruthy();
  expect(within(team).getByText(/TBD/)).toBeTruthy();
  expect(within(team).getByText(/Assignments are not availability confirmations/)).toBeTruthy();
  fireEvent.change(within(team).getByLabelText("Assign Delivery"),{target:{value:""}});
  expect(within(team).getByText(/Unsaved changes are not reflected/)).toBeTruthy();
  vi.spyOn(window,"confirm").mockReturnValue(true);
  fail=true;fireEvent.click(within(team).getByRole("button",{name:"Reload recommendations"}));
  await within(team).findByText("Team not verified · reload required");
  expect(within(team).getByRole("button",{name:"Save assignments"})).toBeDisabled();
  vi.restoreAllMocks();
 });
 it("fails closed on mismatched team identity and stale save in a populated Pursuit row",async()=>{
  const snapshot=initial();
  snapshot.activity.push(["RFP-ALPHA",1,"APP:Pursue","APP-one"]);
  const response={opportunityId:"RFP-ALPHA",workspaceId:"workspace-fixture",revision:2,signature:"test-signature",commercialAvailable:false,directory:[{id:"d",name:"Darian Rodriguez Heyman"},{id:"c",name:"Fixture Consultant"}],roles:[{key:"principal",label:"Principal",duties:"Leadership",person:"d",assignedName:"Darian Rodriguez Heyman",response:"pending",principal:true,ranked:[],choices:["d"]},{key:"delivery",label:"Delivery",duties:"Delivery",person:"c",assignedName:"Fixture Consultant",response:"pending",principal:false,ranked:[],choices:["c"]}]};
  let mismatched=true;
  const bridge=vi.fn(async(url:string,opts?:RequestInit)=>{
   if(url!=="/api/registry/team")return Response.json(snapshot);
   const body=JSON.parse(String(opts?.body));
   if(body.action==="save")return Response.json({error:"Revision conflict"},{status:409});
   return Response.json(mismatched?{...response,opportunityId:"RFP-OTHER"}:response);
  });
  vi.stubGlobal("fetch",bridge);
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  fireEvent.click(screen.getByRole("button",{name:"Pursuit"}));
  const row=within(screen.getByRole("table")).getByText("City of Alpharetta").closest("tr")!;
  const team=within(row).getByRole("region",{name:"Project team"});
  expect(within(team).getByText("Suggested team · saved assignments not loaded")).toBeTruthy();
  expect(bridge.mock.calls.filter(([url])=>url==="/api/registry/team")).toHaveLength(0);
  fireEvent.click(within(team).getByRole("button",{name:"Load team recommendations"}));
  await within(team).findByText("Team not verified · reload required");
  expect(within(team).queryByText("Fixture Consultant")).toBeNull();
  mismatched=false;
  fireEvent.click(within(team).getByRole("button",{name:"Load team recommendations"}));
  await within(team).findByText("Saved team · revision 2");
  expect(within(within(team).getByRole("list",{name:"Project team assignments"})).getByText(/Fixture Consultant/)).toBeTruthy();
  fireEvent.change(within(team).getByLabelText("Assign Delivery"),{target:{value:""}});
  fireEvent.click(within(team).getByRole("button",{name:"Save assignments"}));
  await within(team).findByText("Team not verified · reload required");
  expect(within(team).getByRole("button",{name:"Save assignments"})).toBeDisabled();
  const saves=bridge.mock.calls.filter(([url,opts])=>url==="/api/registry/team"&&JSON.parse(String(opts?.body)).action==="save");
  expect(saves).toHaveLength(1);
  expect(JSON.parse(String(saves[0]![1]?.body))).toEqual({id:"RFP-ALPHA",action:"save",revision:2,signature:"test-signature",assignments:[{key:"delivery",person:""}]});
 });

});
