import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {RfpWorkspace} from "@/components/rfp-workspace";
import {parseRegistry,metrics} from "@/lib/registry-model";
import {projectRegistry,stateCounts,v03WebsiteLedExclusions,profileLabel,deadlineDiagnostics} from "@/lib/profile-view";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const h=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const row=(id:string,state:string,deadline="2099-01-08 18:00 ET",budget:number|string="",basis="unknown")=>[id,"Issuer "+id,"Scope","RFP",deadline,budget,basis,state,"","",1];
const excludedRows=v03WebsiteLedExclusions.map((id,i)=>row(id,i<7?"Research":"Verifying","2099-01-02",10000,"ceiling 10000"));
const kept=[...Array.from({length:10},(_,i)=>row("RFP-KEEP-R"+i,"Research")),row("RFP-KEEP-V0","Verifying","Rolling until selected"),row("RFP-KEEP-V1","Verifying","Unknown")];
const historical=row("RFP-OLD","Past deadline","2020-01-01");
const fixture={retrievedAt:"2026-12-09T12:00:00Z",writerMode:"paused",writable:false,integrityIssues:[],opportunities:[h,...excludedRows,...kept,historical],
 qualification:[["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"],[v03WebsiteLedExclusions[0],"LAB-US-01 v0.2","UNKNOWN",10,100,10,"RESEARCH","Partial"]],
 evidence:[["ID","URL","Evidence origin","Verification status"],["RFP-KEEP-R0","https://example.com/a","RUN-1","Verified"],["RFP-KEEP-R1","https://example.com/b","RUN-1","Original only"]],
 activity:[["ID","Version","Event","Run"],[v03WebsiteLedExclusions[0],1,"APP:Shortlist","APP-1"]],runs:[["Run ID","Date","Profile","Count","Notes"]],sources:[]};
const now=new Date(fixture.retrievedAt);
describe("CP13 profile view projection",()=>{
 it("reduces Research+Verifying 21 to 10+2=12 and preserves every source record",()=>{
  const d=parseRegistry(fixture),before=JSON.stringify(d);
  expect(stateCounts(d.opportunities)).toEqual({research:17,verifying:4,combined:21});
  const c=projectRegistry(d,"v03-candidates");
  expect(stateCounts(c.opportunities)).toEqual({research:10,verifying:2,combined:12});
  expect(projectRegistry(d,"v03-exclusions").opportunities.map(o=>o.id)).toEqual([...v03WebsiteLedExclusions]);
  expect(JSON.stringify(d)).toBe(before);
  expect(c.qualification).toBe(d.qualification);expect(c.evidence).toBe(d.evidence);expect(c.activity).toBe(d.activity);
  expect(projectRegistry(d,"all").opportunities).toHaveLength(22);
 });
 it("projects budget and deadline metrics",()=>{
  const d=parseRegistry(fixture);
  expect(metrics(d,now).ceiling).toBe(70000);expect(metrics(projectRegistry(d,"v03-candidates"),now).ceiling).toBe(0);
  const c=projectRegistry(d,"v03-candidates");
  expect(deadlineDiagnostics(d,c.opportunities)).toEqual({rolling:1,unknown:1,withoutEvidence:11,unverifiedEvidenceRows:1});
 });
 it("never labels non-excluded records as qualified",()=>{expect(profileLabel("RFP-KEEP-R0")).not.toMatch(/qualif/i);});
});
describe("CP13 profile view UI",()=>{
 const load=async()=>{vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(fixture)));render(<RfpWorkspace/>);await screen.findByText("Connected");};
 it("updates counts on selection and keeps excluded/historical items reachable",async()=>{
  await load();
  expect(screen.getByTestId("view-state-counts").textContent).toContain("Research 17 · Verifying 4");
  fireEvent.change(screen.getByRole("combobox",{name:"Profile view"}),{target:{value:"v03-candidates"}});
  expect(screen.getByTestId("view-state-counts").textContent).toContain("Research 10 · Verifying 2 · Shown 13 of 22");
  fireEvent.change(screen.getByRole("combobox",{name:"Profile view"}),{target:{value:"v03-exclusions"}});
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  expect(screen.getByText("7 matching records")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox",{name:"Profile view"}),{target:{value:"all"}});
  fireEvent.click(within(screen.getByRole("navigation",{name:"Workspace"})).getByRole("button",{name:"Archive"}));
  expect(screen.getByText("Issuer RFP-OLD")).toBeTruthy();
 });
 it("keeps profile, lifecycle, stored qualification and manual decision separate",async()=>{
  await load();
  fireEvent.change(screen.getByRole("combobox",{name:"Profile view"}),{target:{value:"v03-exclusions"}});
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  const tr=screen.getByText("Issuer "+v03WebsiteLedExclusions[0]).closest("tr")!;
  expect(within(tr).getByTestId("profile-cell").textContent).toBe("v0.3 website-led exclusion");
  expect(within(tr).getByTestId("lifecycle-cell").textContent).toContain("Active");
  expect(within(tr).getByTestId("decision-cell").textContent).toBe("Shortlist");
  expect(within(tr).getByText(/10–100 · 10% evidence/)).toBeTruthy();
 });
 it("shows deadline diagnostics limits and run-type caveat",async()=>{
  await load();
  fireEvent.click(screen.getByRole("button",{name:"Deadlines"}));
  expect(screen.getByText(/does not provide a complete set of mandatory intermediate deadlines/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Sources"}));
  expect(screen.getByText("Search run history")).toBeTruthy();
  expect(screen.getByText(/do not include an explicit run type/)).toBeTruthy();
 });
});
describe("CP13 profile scope for record-level rows",()=>{
 it("hides an excluded record's qualification, evidence and activity in the candidate view and restores them in All",async()=>{
  const data=structuredClone(fixture);const ex=v03WebsiteLedExclusions[0];
  data.evidence.push([ex,"https://example.com/ex","RUN-1","Original only"]);
  const snapshot=JSON.stringify(data);
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(data)));render(<RfpWorkspace/>);await screen.findByText("Connected");
  const sel=()=>screen.getByRole("combobox",{name:"Profile view"});
  const nav=(n:string)=>fireEvent.click(within(screen.getByRole("navigation",{name:"Workspace"})).getByRole("button",{name:n}));
  expect(screen.getByTestId("registry-counts").textContent).toContain("Qualification rows (all registry): 1 · Evidence rows (all registry): 3 · Activity rows (all registry): 1 · Search runs (all registry): 0");
  fireEvent.change(sel(),{target:{value:"v03-candidates"}});
  expect(screen.getByTestId("registry-counts").textContent).toContain("Qualification rows (selected profile view): 0 · Evidence rows (selected profile view): 2 · Activity rows (selected profile view): 0");
  nav("Qualification");expect(screen.queryByText(ex)).toBeNull();
  nav("Evidence");expect(screen.queryByText("Issuer "+ex+" · 1 evidence records")).toBeNull();
  nav("Activity");expect(screen.queryByText("APP:Shortlist")).toBeNull();
  fireEvent.change(sel(),{target:{value:"all"}});
  nav("Qualification");expect(screen.getByText(ex)).toBeTruthy();
  nav("Evidence");expect(screen.getByText("Issuer "+ex+" · 1 evidence records")).toBeTruthy();
  nav("Activity");expect(screen.getByText("APP:Shortlist")).toBeTruthy();
  nav("Opportunities");const tr=screen.getByText("Issuer "+ex).closest("tr")!;expect(within(tr).getByTestId("decision-cell").textContent).toBe("Shortlist");
  expect(JSON.stringify(data)).toBe(snapshot);
 });
});
