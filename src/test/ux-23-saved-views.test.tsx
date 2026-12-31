import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { emptyFilters } from "@/lib/opportunity-filters";
import type { FilterPreset } from "@/lib/saved-filter-presets";

const account="a".repeat(64);
const saved:FilterPreset={id:"archive-existing",name:"Archive research",snapshot:{view:"Archive",facets:{...emptyFilters,deadline:"expired"},status:"Research",sort:"Issuer",query:"Example"}};
const registry={viewerName:"Test user",viewerPreferenceKey:account,retrievedAt:"2026-12-31T12:00:00Z",opportunities:[["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"],["x","Example issuer","AI","RFP","2027-01-01",1000,"ceiling 1000","Research","","https://example.com",1]],qualification:[],runs:[],sources:[]};

function mockServer(){
 let revision=1,presets=[saved];
 const fetcher=vi.fn(async (url:string,init?:RequestInit)=>{
  if(url==="/api/registry")return Response.json(registry);
  if(url==="/api/registry/presets"){
   if(init?.method==="POST"){const body=JSON.parse(String(init.body));expect(body.revision).toBe(revision);presets=body.presets;revision++;}
   return Response.json({revision,presets});
  }
  throw Error("Unexpected route "+url);
 });
 vi.stubGlobal("fetch",fetcher);
 return {fetcher,remoteChange:(p:FilterPreset)=>{presets=[...presets,p];revision++;},presets:()=>presets};
}
const nav=(name:string)=>fireEvent.click(within(screen.getByRole("navigation",{name:"Workspace"})).getByRole("button",{name}));
const panel=()=>screen.getByRole("region",{name:"Saved filter views"});
const selector=()=>within(panel()).getByRole("combobox",{name:"Saved filter presets"});
const checkSingle=()=>{expect(screen.getAllByRole("region",{name:"Saved filter views"})).toHaveLength(1);expect(screen.getAllByRole("combobox",{name:"Saved filter presets"})).toHaveLength(1);expect(panel().parentElement).toContainElement(screen.getByRole("textbox",{name:"Search opportunities"}));};
const synced=()=>screen.findByText("Synced across devices");
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();window.localStorage.clear();});

describe("UX-23 | one toolbar and isolated list navigation",()=>{
 it("renders one panel across StrictMode, repeated tab navigation, manual and scheduled refresh",async()=>{
  const {fetcher}=mockServer();
  render(<StrictMode><RfpWorkspace/></StrictMode>);
  await screen.findByText("Connected");
  for(const name of ["Opportunities","Archive","Pursuit","Opportunities","Archive"]){
   nav(name);await synced();checkSingle();
   fireEvent.click(screen.getByRole("button",{name:"Refresh"}));
   await waitFor(()=>expect(screen.getByRole("button",{name:"Refresh"})).toBeEnabled());
   checkSingle();
  }
  const count=fetcher.mock.calls.filter(([url])=>url==="/api/registry").length;
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("checkbox",{name:/Auto-refresh/}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(60000);});
  expect(fetcher.mock.calls.filter(([url])=>url==="/api/registry").length).toBeGreaterThan(count);
  checkSingle();
  nav("Overview");expect(screen.queryByRole("region",{name:"Saved filter views"})).toBeNull();
  nav("Calendar");expect(screen.queryByRole("region",{name:"Saved filter views"})).toBeNull();
 });
 it("clears deadline, search, sort and transient editors on navigation; explicit saved views restore their own tab",async()=>{
  mockServer();
  render(<RfpWorkspace/>);await screen.findByText("Connected");
  nav("Opportunities");await synced();
  fireEvent.change(selector(),{target:{value:"starter-due"}});
  expect(screen.getByRole("button",{name:"Remove Deadline window filter"})).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox",{name:"Search opportunities"}),{target:{value:"Example"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Sort opportunities"}),{target:{value:"Budget"}});
  fireEvent.click(screen.getByRole("button",{name:/^Filters/}));
  fireEvent.click(within(panel()).getByRole("button",{name:"Manage presets"}));
  fireEvent.click(within(panel()).getByRole("button",{name:"Save current view"}));
  nav("Archive");await synced();checkSingle();
  expect(screen.queryByRole("button",{name:"Remove Deadline window filter"})).toBeNull();
  expect(screen.getByRole("textbox",{name:"Search opportunities"})).toHaveValue("");
  expect(screen.getByRole("combobox",{name:"Sort opportunities"})).toHaveValue("Deadline");
  expect(screen.getByRole("combobox",{name:"Filter status"})).toHaveValue("All");
  expect(screen.getByRole("button",{name:"Filters"})).toHaveAttribute("aria-expanded","false");
  expect(within(panel()).getByRole("button",{name:"Manage presets"})).toHaveAttribute("aria-expanded","false");
  expect(within(panel()).queryByLabelText("Preset name")).toBeNull();
  expect(within(panel()).queryByRole("option",{name:"Due within 7 days"})).toBeNull();
  nav("Opportunities");await synced();expect(within(panel()).getByRole("option",{name:"Archive research · Archive"})).toBeTruthy();
  fireEvent.change(selector(),{target:{value:saved.id}});await synced();checkSingle();
  expect(screen.getByRole("heading",{name:"Archive"})).toBeTruthy();
  expect(selector()).toHaveValue(saved.id);
  expect(screen.getByRole("textbox",{name:"Search opportunities"})).toHaveValue("Example");
  expect(screen.getByRole("combobox",{name:"Sort opportunities"})).toHaveValue("Issuer");
  expect(screen.getByRole("combobox",{name:"Filter status"})).toHaveValue("Research");
  expect(screen.getByRole("button",{name:"Remove Deadline window filter"})).toBeTruthy();
  nav("Pursuit");await synced();expect(screen.queryByRole("button",{name:"Remove Deadline window filter"})).toBeNull();
 });
 it("retains stored personal views and reflects another device's changes on focus",async()=>{
  const server=mockServer();render(<RfpWorkspace/>);await screen.findByText("Connected");
  nav("Opportunities");await synced();
  fireEvent.click(within(panel()).getByRole("button",{name:"Save current view"}));
  fireEvent.change(within(panel()).getByLabelText("Preset name"),{target:{value:"UX-23 test view"}});
  fireEvent.click(within(panel()).getByRole("button",{name:"Save preset"}));
  await screen.findByText("Preset saved.");
  expect(server.presets()).toContainEqual(saved);
  expect(server.presets()).toHaveLength(2);
  nav("Archive");await synced();expect(within(panel()).getByRole("option",{name:"UX-23 test view · Opportunities"})).toBeTruthy();
  const remote={...saved,id:"remote-new",name:"Remote preset"};
  server.remoteChange(remote);
  fireEvent(window,new Event("focus"));
  await within(panel()).findByRole("option",{name:"Remote preset"});
  checkSingle();
  expect(server.fetcher.mock.calls.filter(([url,init])=>url!=="/api/registry/presets"&&init?.method==="POST")).toHaveLength(0);
 });
});
