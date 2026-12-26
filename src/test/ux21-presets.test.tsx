import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {RfpWorkspace} from "@/components/rfp-workspace";
import {emptyFilters} from "@/lib/opportunity-filters";
import {presetStorageKey,quickPresets,validSnapshot,type FilterSnapshot,type FilterPreset} from "@/lib/saved-filter-presets";
import {mergeLegacyPresets,type PreferenceState} from "@/lib/account-filter-presets";
const josh="a".repeat(64),darian="b".repeat(64);
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const fixture=(key:string)=>({viewerPreferenceKey:key,viewerName:"Signed-in viewer",retrievedAt:"2026-12-26T12:00:00Z",integrityIssues:[],qualification:[],sources:[],evidence:[],runs:[],activity:[["ID","Version","Event","Run"]],writable:true,
 opportunities:[header,["RFP-A","Atlas","Marketing communications and AI assessment","RFP","2099-01-14",50000,"fixed","Research","Geography flag: European engagement\nDelivery model: Remote","https://example.org/a",1],["RFP-B","Beacon","Strategic planning","RFP","2099-02-20",250000,"fixed","Research","Geography flag: North America","https://example.org/b",1]]});
const snapshot:FilterSnapshot={view:"Opportunities",facets:{...emptyFilters,geography:"international",delivery:"remote",skill:"marketing communications"},status:"Research",sort:"Newest discovered",query:"Atlas"};
const key=(account:string)=>presetStorageKey(account)!;
const store=new Map<string,PreferenceState>();
const get=(account:string)=>store.get(account)??{revision:0,presets:[]};
const open=async(account:string)=>{
 const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  if(String(input)==="/api/registry/presets"){
   if(new Headers(init?.headers).get("X-RFP-Preference-Account")!==account)return Response.json({}, {status:403});
   if(init?.method==="POST"){
    const body=JSON.parse(String(init.body));const current=get(account);
    if(body.revision!==current.revision)return Response.json(current,{status:409});
    const state={revision:current.revision+1,presets:body.presets};store.set(account,state);return Response.json(state);
   }
   return Response.json(get(account));
  }
  return Response.json(fixture(account));
 });vi.stubGlobal("fetch",fetcher);
 const component=render(<RfpWorkspace/>);await screen.findByText("Connected");fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));await waitFor(()=>expect((screen.getByRole("button",{name:"Save current view"}) as HTMLButtonElement).disabled).toBe(false));return {component,fetcher};
};
const saveNamed=(name:string)=>{fireEvent.click(screen.getByRole("button",{name:"Save current view"}));fireEvent.change(screen.getByRole("textbox",{name:"Preset name"}),{target:{value:name}});fireEvent.click(screen.getByRole("button",{name:"Save preset"}));};
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear();store.clear();});
describe("UX-21 account-synchronized filter presets",()=>{
 it("persists all facets, query, state and sort across independent browser storage and never mutates the registry",async()=>{
  const {component,fetcher}=await open(josh);
  fireEvent.click(screen.getByRole("button",{name:"Filters"}));
  fireEvent.change(screen.getByRole("combobox",{name:"Geography"}),{target:{value:"international"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Delivery model"}),{target:{value:"remote"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Service area"}),{target:{value:"marketing communications"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Filter status"}),{target:{value:"Research"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Sort opportunities"}),{target:{value:"Newest discovered"}});
  fireEvent.change(screen.getByRole("textbox",{name:"Search opportunities"}),{target:{value:"Atlas"}});
  saveNamed("My international work");await screen.findByText("Preset saved.");
  const saved=get(josh).presets;expect(saved).toHaveLength(1);expect(saved[0]!.snapshot).toEqual(snapshot);expect(localStorage.getItem(key(josh))).toBeNull();
  expect(fetcher.mock.calls.filter(([url,opts])=>String(url)!=="/api/registry/presets"&&opts?.method==="POST")).toHaveLength(0);
  component.unmount();localStorage.clear();await open(josh);
  fireEvent.change(screen.getByRole("combobox",{name:"Saved filter presets"}),{target:{value:saved[0]!.id}});
  expect(screen.getByRole("article",{name:"Review Atlas"})).toBeTruthy();expect(screen.queryByRole("article",{name:"Review Beacon"})).toBeNull();
  expect(screen.getByRole("textbox",{name:"Search opportunities"})).toHaveProperty("value","Atlas");expect(screen.getByRole("combobox",{name:"Filter status"})).toHaveProperty("value","Research");expect(screen.getByRole("combobox",{name:"Sort opportunities"})).toHaveProperty("value","Newest discovered");
  fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));expect(screen.getByRole("article",{name:"Review Beacon"})).toBeTruthy();expect(get(josh).presets).toEqual(saved);
 });
 it("isolates accounts, imports only the matching namespace and supports explicit management",async()=>{
  localStorage.setItem(key(josh),JSON.stringify([{id:"private-josh",name:"Josh only",snapshot}]));
  const {component}=await open(darian);
  const select=screen.getByRole("combobox",{name:"Saved filter presets"});
  expect(within(select).queryByRole("option",{name:"Josh only"})).toBeNull();
  fireEvent.change(select,{target:{value:"starter-north-america"}});
  expect(screen.getByRole("article",{name:"Review Beacon"})).toBeTruthy();expect(screen.queryByRole("article",{name:"Review Atlas"})).toBeNull();
  saveNamed("Darian home");await screen.findByText("Preset saved.");
  saveNamed("darian HOME");await screen.findByText("A preset with this name already exists.");
  fireEvent.click(screen.getByRole("button",{name:"Cancel"}));fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));
  fireEvent.click(screen.getByRole("button",{name:"Manage presets"}));fireEvent.click(screen.getByRole("button",{name:"Update Darian home from current view"}));await screen.findByText("Preset updated.");expect(get(darian).presets[0]!.snapshot.facets).toEqual(emptyFilters);
  fireEvent.click(screen.getByRole("button",{name:"Rename Darian home"}));fireEvent.change(screen.getByRole("textbox",{name:"Rename preset"}),{target:{value:"Darian pipeline"}});fireEvent.click(screen.getByRole("button",{name:"Rename"}));await screen.findByText("Preset renamed.");
  fireEvent.click(screen.getByRole("button",{name:"Delete Darian pipeline"}));await screen.findByText("Preset deleted.");expect(get(darian).presets).toEqual([]);expect(localStorage.getItem(key(josh))).not.toBeNull();
  component.unmount();await open(josh);expect(get(josh).presets[0]!.name).toBe("Josh only");expect(localStorage.getItem(key(josh))).toBeNull();
 });
 it("refreshes rather than losing a concurrent device change",async()=>{
  await open(josh);store.set(josh,{revision:1,presets:[{id:"remote",name:"Remote device",snapshot}]});
  saveNamed("My view");await screen.findByText("Presets changed on another device. Review the refreshed list and retry.");
  expect(get(josh).presets.map(p=>p.name)).toEqual(["Remote device"]);
  fireEvent.click(screen.getByRole("button",{name:"Save preset"}));await screen.findByText("Preset saved.");expect(get(josh).presets.map(p=>p.name)).toEqual(["Remote device","My view"]);
 });
 it("preserves distinct legacy versions, skips duplicates, and validates filters",()=>{
  const original:FilterPreset={id:"x",name:"Older",snapshot};const other:FilterPreset={...original,snapshot:{...snapshot,query:"Different"}};
  const merged=mergeLegacyPresets([original],[other]);expect(merged).toHaveLength(2);expect(merged[1]!.name).toBe("Older (device)");expect(mergeLegacyPresets(merged,[other])).toEqual(merged);
  expect(validSnapshot({...snapshot,facets:{...snapshot.facets,geography:"invalid"}})).toBe(false);expect(quickPresets.every(p=>validSnapshot(p.snapshot))).toBe(true);expect(presetStorageKey("Josh Hirsch")).toBeNull();
 });
});
