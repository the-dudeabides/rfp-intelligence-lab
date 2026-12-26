import { afterEach,describe,expect,it,vi } from "vitest";
import { cleanup,fireEvent,render,screen,within } from "@testing-library/react";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { emptyFilters,opportunityCategories,opportunityTags,matchesOpportunity,discoveryDay } from "@/lib/opportunity-filters";
import { parseRegistry } from "@/lib/registry-model";
import { timeframeEvent } from "@/lib/timeframe-report";
const fixture=()=>({retrievedAt:"2026-12-26T12:00:00Z",writable:true,integrityIssues:[],qualification:[],sources:[],evidence:[],
 runs:[["Run ID","Date","Profile","Count","Notes"],["RFP-04-IMPORT-001","2099-01-01","Profile",1,"Initial intake"],["RFP-RUN-B","2099-01-06","Profile",0,"Amendment"]],
 activity:[["ID","Version","Event","Run"],["RFP-A",1,"DISCOVERED","RFP-04-IMPORT-001"],["RFP-A",2,"AMENDED","RFP-RUN-B"]],
 opportunities:[["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"],
 ["RFP-A","Atlas","Marketing communications and AI assessment","RFP","2099-01-14",50000,"fixed","Research","Geography flag: European engagement\nDelivery model: Remote","https://example.org/a",2],
 ["RFP-B","Beacon","Strategic planning","RFP","2099-02-20",250000,"fixed","Research","Geography flag: North America","https://example.org/b",1],
 ["RFP-C","Unknown issuer","Online application","RFP","Rolling",null,"unknown","Research","","https://example.org/c",1]]});
const now=new Date("2099-01-07T01:00:00Z");
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear();});
describe("UX-21 category projection",()=>{
 it("uses the same categories for tag and combined filtering, and never writes source records",()=>{
 const data=parseRegistry(fixture()),[a,b,c]=data.opportunities;
 data.activity.push([a!.id,"2",timeframeEvent({status:"confirmed",period:"January–April 2099",evidence:"Confirmed issuer timeline",sourceUrl:a!.url}),"TIMEFRAME-a"]);
 const before=JSON.stringify(data);
 const categories=opportunityCategories(a!,data,now);
 expect(categories.geography).toEqual(["international","europe"]);
 expect(categories.skill).toEqual(expect.arrayContaining(["marketing communications","artificial intelligence"]));
 expect(categories.budget).toEqual(["50to100"]);expect(categories.deadline).toEqual(["8to14"]);
 expect(categories.delivery).toEqual(["remote"]);expect(categories.duration).toEqual(["3to6"]);expect(categories.discovered).toEqual(["7"]);
 expect(discoveryDay(a!,data)).toBe("2099-01-01");
 expect(matchesOpportunity(a!,data,now,{...emptyFilters,geography:"international",skill:"marketing communications",delivery:"remote",duration:"3to6"})).toBe(true);
 for(const tag of opportunityTags(a!,data,now))expect(matchesOpportunity(a!,data,now,{...emptyFilters,[tag.key]:tag.value})).toBe(true);
 expect(opportunityCategories(b!,data,now).budget).toEqual(["250plus"]);
 const unknown=opportunityCategories(c!,data,now);
 expect(unknown.delivery).toEqual(["unknown"]);expect(unknown.duration).toEqual(["unknown"]);expect(unknown.discovered).toEqual(["unknown"]);
 expect(unknown.geography).toEqual(["unknown"]);expect(JSON.stringify(data)).toBe(before);
 });
 it("classifies explicit source-bound initial terms and keeps ambiguous bands unknown",()=>{
 const data=parseRegistry(fixture()),o=data.opportunities[0]!;
 for(const [period,band] of [["6 months from contract signing (initial; extension optional)","6to12"],["January–April 2099 (anticipated)","3to6"],["Initial 1-year term; two optional renewals","12plus"],["Approximately 6–9 months from contract execution","6to12"],["3–6 months from February 2099","unknown"],["Expected start February 2099; end not verified","unknown"]]){
  data.activity.push([o.id,"2",timeframeEvent({status:"confirmed",period:period!,evidence:"Issuer term",sourceUrl:o.url}),"TIMEFRAME-test"]);
  expect(opportunityCategories(o,data,now).duration).toEqual([band]);
 }
 });
 it("normalizes recorded delivery evidence without upgrading caveats or submission logistics",()=>{
 const data=parseRegistry(fixture()),o={...data.opportunities[0]!,scope:"Strategy"};
 for(const [notes,expected] of [["Remote US contract Feb–Aug 2099","remote"],["Virtual delivery permitted.","remote"],["Weekly onsite Norwalk and events","onsite"],["Hybrid expectations and travel costs need review.","unknown"],["Confirm onsite needs and remote eligibility","unknown"],["Submit online; possible in-person finalist presentation.","unknown"]]){
  expect(opportunityCategories({...o,notes:notes!},data,now).delivery).toEqual([expected]);
 }
 });
 it("classifies a newly ingested opportunity without hardcoded ID or a second writer",()=>{
 const data=parseRegistry(fixture()),newRecord={...data.opportunities[0]!,id:"RFP-NEW",scope:"Website redesign and Salesforce migration",notes:"Geography flag: North America\nDelivery model: Hybrid"};
 const cat=opportunityCategories(newRecord,data,now);
 expect(cat.geography).toEqual(["north-america"]);expect(cat.skill).toEqual(expect.arrayContaining(["web development","technology consulting"]));expect(cat.delivery).toEqual(["hybrid"]);expect(cat.discovered).toEqual(["unknown"]);
 });
 it("applies and clears a tag filter on opportunity cards and the advanced table without mutation",async()=>{
 const fetcher=vi.fn(async()=>Response.json(fixture()));vi.stubGlobal("fetch",fetcher);
 render(<RfpWorkspace/>);await screen.findByText("Connected");fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
 const atlas=await screen.findByRole("article",{name:"Review Atlas"});
 fireEvent.click(within(atlas).getByRole("button",{name:"Filter by International"}));
 expect(screen.queryByRole("article",{name:"Review Beacon"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Filters (1)"}));
 fireEvent.change(screen.getByLabelText("Delivery model"),{target:{value:"remote"}});
 expect(screen.getByRole("article",{name:"Review Atlas"})).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));
 expect(within(screen.getByRole("table")).getByText("Atlas")).toBeTruthy();
 expect(within(screen.getByRole("table")).queryByText("Beacon")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));
 expect(within(screen.getByRole("table")).getByText("Beacon")).toBeTruthy();expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
