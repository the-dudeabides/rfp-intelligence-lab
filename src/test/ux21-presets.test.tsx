import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {RfpWorkspace} from "@/components/rfp-workspace";
import {emptyFilters} from "@/lib/opportunity-filters";
import {presetStorageKey,readPresets,quickPresets,validSnapshot,type FilterSnapshot} from "@/lib/saved-filter-presets";
const josh="a".repeat(64),darian="b".repeat(64);
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const fixture=(key:string)=>({viewerPreferenceKey:key,viewerName:"Signed-in viewer",retrievedAt:"2026-12-26T12:00:00Z",integrityIssues:[],qualification:[],sources:[],evidence:[],runs:[],activity:[["ID","Version","Event","Run"]],writable:true,
 opportunities:[header,["RFP-A","Atlas","Marketing communications and AI assessment","RFP","2099-01-14",50000,"fixed","Research","Geography flag: European engagement\nDelivery model: Remote","https://example.org/a",1],["RFP-B","Beacon","Strategic planning","RFP","2099-02-20",250000,"fixed","Research","Geography flag: North America","https://example.org/b",1]]});
const snapshot:FilterSnapshot={view:"Opportunities",facets:{...emptyFilters,geography:"international",delivery:"remote",skill:"marketing communications"},status:"Research",sort:"Newest discovered",query:"Atlas"};
const key=(account:string)=>presetStorageKey(account)!;
const open=async(account:string)=>{const fetcher=vi.fn(async()=>Response.json(fixture(account)));vi.stubGlobal("fetch",fetcher);const component=render(<RfpWorkspace/>);await screen.findByText("Connected");fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));await waitFor(()=>expect((screen.getByRole("button",{name:"Save current view"}) as HTMLButtonElement).disabled).toBe(false));return {component,fetcher};};
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear();});
describe("UX-21 personal saved filter presets",()=>{
 it("saves all facets, query, state and sort, restores on a fresh render, and does not mutate the registry",async()=>{
  const {component,fetcher}=await open(josh);
  fireEvent.click(screen.getByRole("button",{name:"Filters"}));
  fireEvent.change(screen.getByRole("combobox",{name:"Geography"}),{target:{value:"international"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Delivery model"}),{target:{value:"remote"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Service area"}),{target:{value:"marketing communications"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Filter status"}),{target:{value:"Research"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Sort opportunities"}),{target:{value:"Newest discovered"}});
  fireEvent.change(screen.getByRole("textbox",{name:"Search opportunities"}),{target:{value:"Atlas"}});
  fireEvent.click(screen.getByRole("button",{name:"Save current view"}));
  fireEvent.change(screen.getByRole("textbox",{name:"Preset name"}),{target:{value:"My international work"}});
  fireEvent.click(screen.getByRole("button",{name:"Save preset"}));
  const saved=readPresets(localStorage.getItem(key(josh)));expect(saved).toHaveLength(1);expect(saved[0]!.snapshot).toEqual(snapshot);expect(fetcher).toHaveBeenCalledTimes(1);
  component.unmount();
  const next=await open(josh);
  fireEvent.change(screen.getByRole("combobox",{name:"Saved filter presets"}),{target:{value:saved[0]!.id}});
  expect(screen.getByRole("article",{name:"Review Atlas"})).toBeTruthy();expect(screen.queryByRole("article",{name:"Review Beacon"})).toBeNull();
  expect(screen.getByRole("textbox",{name:"Search opportunities"})).toHaveProperty("value","Atlas");expect(screen.getByRole("combobox",{name:"Filter status"})).toHaveProperty("value","Research");expect(screen.getByRole("combobox",{name:"Sort opportunities"})).toHaveProperty("value","Newest discovered");
  fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));expect(screen.getByRole("article",{name:"Review Beacon"})).toBeTruthy();expect(readPresets(localStorage.getItem(key(josh)))).toEqual(saved);expect(next.fetcher).toHaveBeenCalledTimes(1);
 });
 it("isolates accounts, supports quick views, rejects duplicates, and updates, renames and deletes explicitly",async()=>{
  localStorage.setItem(key(josh),JSON.stringify([{id:"private-josh",name:"Josh only",snapshot}]));
  const {component,fetcher}=await open(darian);
  const select=screen.getByRole("combobox",{name:"Saved filter presets"});
  expect(within(select).queryByRole("option",{name:"Josh only"})).toBeNull();
  fireEvent.change(select,{target:{value:"starter-north-america"}});
  expect(screen.getByRole("article",{name:"Review Beacon"})).toBeTruthy();expect(screen.queryByRole("article",{name:"Review Atlas"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Save current view"}));fireEvent.change(screen.getByRole("textbox",{name:"Preset name"}),{target:{value:"Darian home"}});fireEvent.click(screen.getByRole("button",{name:"Save preset"}));
  fireEvent.click(screen.getByRole("button",{name:"Save current view"}));fireEvent.change(screen.getByRole("textbox",{name:"Preset name"}),{target:{value:"darian HOME"}});fireEvent.click(screen.getByRole("button",{name:"Save preset"}));expect(screen.getByRole("alert")).toHaveTextContent("A preset with this name already exists.");
  fireEvent.click(screen.getByRole("button",{name:"Cancel"}));
  fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));
  fireEvent.click(screen.getByRole("button",{name:"Manage presets"}));fireEvent.click(screen.getByRole("button",{name:"Update Darian home from current view"}));expect(readPresets(localStorage.getItem(key(darian)))[0]!.snapshot.facets).toEqual(emptyFilters);
  fireEvent.click(screen.getByRole("button",{name:"Rename Darian home"}));fireEvent.change(screen.getByRole("textbox",{name:"Rename preset"}),{target:{value:"Darian pipeline"}});fireEvent.click(screen.getByRole("button",{name:"Rename"}));expect(readPresets(localStorage.getItem(key(darian)))[0]!.name).toBe("Darian pipeline");
  fireEvent.click(screen.getByRole("button",{name:"Delete Darian pipeline"}));expect(readPresets(localStorage.getItem(key(darian)))).toEqual([]);expect(readPresets(localStorage.getItem(key(josh)))[0]!.name).toBe("Josh only");expect(fetcher).toHaveBeenCalledTimes(1);
  component.unmount();
 });
 it("applies a saved view across workspace tabs and hides presets if signed out",async()=>{
  localStorage.setItem(key(josh),JSON.stringify([{id:"archive-check",name:"Archived international",snapshot:{...snapshot,view:"Archive"}}]));
  const {component,fetcher}=await open(josh);fireEvent.change(screen.getByRole("combobox",{name:"Saved filter presets"}),{target:{value:"archive-check"}});expect(screen.getByRole("heading",{name:"Archive"})).toBeTruthy();expect(screen.getByRole("textbox",{name:"Search opportunities"})).toHaveProperty("value","Atlas");expect(fetcher).toHaveBeenCalledTimes(1);component.unmount();
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:401})));render(<RfpWorkspace/>);await screen.findByText("Sign in required");expect(screen.queryByRole("combobox",{name:"Saved filter presets"})).toBeNull();
 });
 it("rejects malformed storage instead of silently widening a filter; quick views remain valid",()=>{
  expect(()=>readPresets("[{\"id\":\"x\",\"name\":\"x\",\"snapshot\":{}}]")).toThrow();
  expect(validSnapshot({...snapshot,facets:{...snapshot.facets,geography:"invalid"}})).toBe(false);expect(quickPresets.every(p=>validSnapshot(p.snapshot))).toBe(true);
  expect(presetStorageKey("Josh Hirsch")).toBeNull();
 });
});
