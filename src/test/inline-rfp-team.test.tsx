import {afterEach,describe,expect,it,vi} from "vitest";
import {fireEvent,render,screen,waitFor,cleanup} from "@testing-library/react";
import {OpportunityTeamBuilder} from "@/components/opportunity-team-builder";
import {parseRegistry} from "@/lib/registry-model";
const fixture={retrievedAt:"2026-12-26T12:00:00Z",qualification:[],runs:[],sources:[],opportunities:[["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"],["RFP-TEST","Synthetic","Strategic planning","RFP","2099-01-01",100000,"fixed","Research","","https://example.org",1]]};
const data=parseRegistry(fixture);
const shape={opportunityId:"RFP-TEST",workspaceId:"internal-test",revision:null,signature:"a".repeat(64),commercialAvailable:true,directory:[{id:"a",name:"Alice"},{id:"b",name:"Bob"}],roles:[{key:"strategy",label:"Strategy Lead",duties:"Plan",person:"",assignedName:"",response:"pending",principal:false,ranked:[{id:"a",name:"Alice",match:"Role preferred"},{id:"b",name:"Bob",match:"Direct skill match"}],choices:["a","b"]}]};
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
describe("RFP inline Team Builder",()=>{
 it("loads exact opportunity on demand, ranks backups, and saves explicit assignment only",async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(shape)).mockResolvedValueOnce(Response.json({...shape,revision:1,roles:[{...shape.roles[0],person:"b"}]}));
  vi.stubGlobal("fetch",fetcher);
  render(<OpportunityTeamBuilder opportunity={data.opportunities[0]!} data={data}/>);
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Load team recommendations"}));
  await screen.findByText("Top recommendation: Alice");
  expect(screen.getByText("Backup 1: Bob")).toBeTruthy();
  expect(JSON.parse(fetcher.mock.calls[0]![1]!.body)).toEqual({id:"RFP-TEST",action:"load"});
  expect((screen.getByRole("button",{name:"Save assignments"}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Assign Strategy Lead"),{target:{value:"b"}});
  fireEvent.click(screen.getByRole("button",{name:"Save assignments"}));
  await screen.findByText("Assignments saved · revision 1");
  expect(JSON.parse(fetcher.mock.calls[1]![1]!.body)).toEqual({id:"RFP-TEST",action:"save",revision:null,signature:shape.signature,assignments:[{key:"strategy",person:"b"}]});
  expect((screen.getByLabelText("Assign Strategy Lead") as HTMLSelectElement).value).toBe("b");
 });
 it("shows connection failure and preserves full Team Builder link",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({error:"Team Builder unavailable"},{status:503})));
  render(<OpportunityTeamBuilder opportunity={data.opportunities[0]!} data={data}/>);
  fireEvent.click(screen.getByRole("button",{name:"Load team recommendations"}));
  await waitFor(()=>expect(screen.getByRole("alert").textContent).toBe("Team Builder unavailable"));
  expect(screen.getByRole("link",{name:"Open Team Builder"}).getAttribute("href")).toContain("opportunity=RFP-TEST");
 });
});
