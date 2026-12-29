import { afterEach,describe,expect,it,vi } from "vitest";
import { cleanup,fireEvent,render,screen,within } from "@testing-library/react";
import { RfpWorkspace } from "@/components/rfp-workspace";
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear();});
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const row=(id:string,type:string,deadline:string,state="Research")=>["RFP-"+id,id,"Consulting",type,deadline,"","unknown",state,"","https://example.org/"+id,1];
const fixture={retrievedAt:"2026-12-26T12:00:00Z",opportunities:[header,...Array.from({length:7},(_,i)=>row("Needs-check-"+i,"RFP","Unknown")),row("Unclassified","UNKNOWN","Unknown"),row("Market-only","RFI","Unknown"),row("Fixed","RFP","2099-01-19")],qualification:[],activity:[["ID","Version","Event","Run"]],evidence:[],sources:[],runs:[],writable:false,writerMode:"paused"};
describe("UX-22 authenticated workspace",()=>{
 it("exposes all seven verification records under the same native filter, with clickable tags and no More",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(fixture)));render(<RfpWorkspace/>);
  await screen.findByText("Connected");
  expect(screen.queryByRole("button",{name:"More"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));
  fireEvent.click(screen.getByRole("button",{name:"Filters"}));
  fireEvent.change(screen.getByRole("combobox",{name:"Research status"}),{target:{value:"verification"}});
  for(let i=0;i<7;i++)expect(screen.getByRole("article",{name:"Review Needs-check-"+i})).toBeTruthy();
  expect(screen.queryByRole("article",{name:"Review Unclassified"})).toBeNull();
  expect(screen.queryByRole("article",{name:"Review Market-only"})).toBeNull();
  expect(screen.queryByRole("article",{name:"Review Fixed"})).toBeNull();
  expect(within(screen.getByRole("article",{name:"Review Needs-check-0"})).queryByRole("button",{name:"Filter by Verification required"})).toBeNull();
  expect(screen.getByRole("combobox",{name:"Research status"})).toHaveValue("verification");
 });
 it("does not reveal operational navigation until registry authentication succeeds",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:401})));render(<RfpWorkspace operatorMode/>);
  await screen.findByText("Sign in required");
  expect(screen.queryByRole("navigation",{name:"Operational diagnostics"})).toBeNull();
 });
});
