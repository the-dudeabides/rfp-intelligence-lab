import { afterEach,describe,expect,it,vi } from "vitest";
import { cleanup,fireEvent,render,screen,within } from "@testing-library/react";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { emptyFilters,geography,matchesOpportunity,researchGaps,withinPacificDays } from "@/lib/opportunity-filters";
import { noteEvent,visibleManualNote,budgetEvent } from "@/lib/opportunity-review";
import { parseRegistry,type Opportunity } from "@/lib/registry-model";
const fixture=()=>({retrievedAt:"2026-12-26T12:00:00Z",writable:true,integrityIssues:[],qualification:[],runs:[],sources:[],evidence:[],activity:[["ID","Version","Event","Run"]],
 opportunities:[["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"],
 ["RFP-TEST-NA","North example","Marketing communications and branding","RFP","2099-01-07 00:30 ET",75000,"range 25000-75000","Research","Geography flag: North America","https://example.org/na",1],
 ["RFP-TEST-INT","Global example","AI assessment","RFP","2099-01-07",null,"Unknown","Research","Geography flag: International engagement","https://example.org/global",1],
 ["RFP-TEST-UNK","Unknown example","Planning","RFP","2099-01-08",150000,"ceiling 150000 annual","Research","","https://example.org/unknown",1]]});
const now=new Date("2099-01-07T01:00:00Z");
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear();});
describe("DAR-02 opportunity filters and evidence",()=>{
 it("distinguishes audited North America including Canada, global, and unclassified; no inference from names",()=>{
  const data=parseRegistry(fixture()),[na,global,unknown]=data.opportunities as [Opportunity,Opportunity,Opportunity];
  expect(geography(na)).toBe("north-america");expect(geography(global)).toBe("international");
  expect(geography({...unknown,issuer:"North America US Canada"})).toBe("unknown");
  expect(geography({...global,id:"RFP-INNOVATION-SASKATCHEWAN-S-26-13-AI"})).toBe("north-america");
  expect(geography({...unknown,id:"RFP-PENINSULA-FAMILY-SERVICE-COMMS-PLANNING-2027"})).toBe("north-america");
  expect(geography({...unknown,id:"RFP-PDR-COALITION-COORDINATION-2027"})).toBe("north-america");
  expect(matchesOpportunity(na,data,now,{...emptyFilters,geography:"north-america",skill:"marketing communications",budget:"25to75",deadline:"7"})).toBe(true);
  expect(matchesOpportunity(na,data,now,{...emptyFilters,geography:"international"})).toBe(false);
  expect(matchesOpportunity(unknown,data,now,{...emptyFilters,budget:"unknown"})).toBe(true);
  expect(withinPacificDays(na,now,0)).toBe(true); // Pacific Jan 6, not ET Jan 7
 });
 it("uses the latest manual working budget, searchable supported scope and user notes",()=>{
  const data=parseRegistry(fixture()),o=data.opportunities[0]!;
  data.activity.push([o.id,"1",budgetEvent({amount:160000,note:"Manual issuer quote"}),"BUDGET-example"]);
  data.activity.push([o.id,"1",noteEvent({text:"Special project keyword"}),"NOTE-example"]);
  expect(matchesOpportunity(o,data,now,{...emptyFilters,budget:"150plus"})).toBe(true);
  expect(matchesOpportunity(o,data,now,{...emptyFilters,budget:"25to75"})).toBe(false);
  expect(matchesOpportunity(o,data,now,emptyFilters,"special project keyword")).toBe(true);
  expect(matchesOpportunity({...o,scopeEnrichment:{overview:"Distinct enriched phrase",components:[],level:"recorded"}},data,now,emptyFilters,"enriched phrase")).toBe(true);
 });
 it("separates source-bound structured timeframe evidence from actual user notes",()=>{
  const data=parseRegistry(fixture()),o=data.opportunities[0]!;
  const marker="Timeframe evidence: "+JSON.stringify({status:"published",period:"February–July 2099",evidence:"Issuer states this period",sourceUrl:o.url});
  data.activity.push([o.id,"1",noteEvent({text:marker}),"NOTE-example"]);
  expect(visibleManualNote(o,data)).toBeNull();
  expect(researchGaps(o,data).timeframe).toBe(false);
  data.activity.push([o.id,"1",noteEvent({text:marker+"\nManual follow-up"}),"NOTE-example2"]);
  expect(visibleManualNote(o,data)?.note.text).toContain("Manual follow-up");
  const other=parseRegistry(fixture());
  other.activity.push([o.id,"1",noteEvent({text:marker.replace(o.url,"https://unbound.example/")}),"NOTE-example"]);
  expect(visibleManualNote(o,other)).not.toBeNull();
  expect(researchGaps(o,other).timeframe).toBe(true);
 });
 it("applies the same filters to cards and advanced table; navigation resets and metrics stay canonical",async()=>{
  const snapshot=fixture();
  const fetcher=vi.fn(async()=>Response.json(snapshot));
  vi.stubGlobal("fetch",fetcher);render(<RfpWorkspace/>);await screen.findByText("Connected");
  expect(screen.getByRole("button",{name:/Awaiting your decision 3/})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  fireEvent.click(screen.getByRole("button",{name:"Filters"}));
  fireEvent.change(screen.getByLabelText("Geography"),{target:{value:"international"}});
  expect(screen.getByRole("article",{name:"Review Global example"})).toBeTruthy();
  expect(screen.queryByRole("article",{name:"Review North example"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
  expect(within(screen.getByRole("table")).getByText("Global example")).toBeTruthy();
  expect(within(screen.getByRole("table")).queryByText("North example")).toBeNull();
  expect(screen.getByText("1 matching records")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));
  expect(screen.getByText("3 matching records")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Overview"}));
  expect(screen.getByRole("button",{name:/Awaiting your decision 3/})).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
