import {afterEach,describe,expect,it,vi} from "vitest";
import {serveProposalLifecycle} from "@/lib/proposal-lifecycle.server";
import {emptyProposal,type ProposalRecord} from "@/lib/proposal-lifecycle";
const backend={supabaseUrl:"https://example.invalid",supabaseServiceKey:"test-secret"};
const access={actor:"user@example.invalid",account:"test-account",canWrite:true,canonicalIds:new Set(["rfp-1"])};
const now=new Date("2026-12-29T17:00:00Z");
const proposal=emptyProposal("rfp-1");
const request=(body?:unknown,origin="https://lab.example.invalid",account=access.account)=>new Request("https://lab.example.invalid/api/registry/proposals",{method:body===undefined?"GET":"POST",headers:{"X-RFP-Preference-Account":account,origin,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const rows=(data:unknown[],count=data.length)=>Response.json(data,{headers:{"Content-Range":data.length?"0-"+(data.length-1)+"/"+count:"*/"+count}});
afterEach(()=>vi.unstubAllGlobals());
describe("shared proposal persistence",()=>{
 it("rejects foreign origin, account mismatch and read-only writes without network",async()=>{
  const net=vi.fn();vi.stubGlobal("fetch",net);
  expect((await serveProposalLifecycle(request(proposal,"https://other.invalid"),backend,access,now)).status).toBe(403);
  expect((await serveProposalLifecycle(request(undefined,undefined,"wrong"),backend,access,now)).status).toBe(403);
  expect((await serveProposalLifecycle(request(proposal),backend,{...access,canWrite:false},now)).status).toBe(403);
  expect(net).not.toHaveBeenCalled();
 });
 it("loads empty authoritative repository, not synthetic records",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(rows([])));
  expect(await (await serveProposalLifecycle(request(),backend,access,now)).json()).toEqual({records:[],canWrite:true});
 });
 it("fails closed on truncated or unavailable data",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(rows([],1)));
  expect((await serveProposalLifecycle(request(),backend,access,now)).status).toBe(503);
 });
 it("rejects noncanonical record without a backend call",async()=>{
  const net=vi.fn();vi.stubGlobal("fetch",net);
  expect((await serveProposalLifecycle(request({...proposal,opportunityId:"other"}),backend,access,now)).status).toBe(404);
  expect(net).not.toHaveBeenCalled();
 });
 it("uses atomic RPC with actor from session and exact revision",async()=>{
  const proposed={...proposal,ownerId:access.account},saved={...proposed,revision:1};
  const net=vi.fn().mockResolvedValueOnce(rows([])).mockResolvedValueOnce(Response.json(saved));
  vi.stubGlobal("fetch",net);
  const response=await serveProposalLifecycle(request(proposed),backend,access,now);
  expect(response.status).toBe(200);expect(await response.json()).toEqual({record:saved});
  expect(String(net.mock.calls[1]![0])).toContain("/rpc/rfp_save_proposal");
  expect(JSON.parse(net.mock.calls[1]![1].body)).toEqual({p_opportunity_id:"rfp-1",p_expected_revision:0,p_record:saved,p_actor:access.actor});
 });
 it("rejects unverified correspondence and impersonation",async()=>{
  const net=vi.fn().mockImplementation(()=>Promise.resolve(rows([])));vi.stubGlobal("fetch",net);
  expect((await serveProposalLifecycle(request({...proposal,correspondenceRef:"thread"}),backend,access,now)).status).toBe(403);
  expect((await serveProposalLifecycle(request({...proposal,ownerId:"other"}),backend,access,now)).status).toBe(403);
  expect(net).toHaveBeenCalledTimes(2);
 });
 it("returns conflict for stale revision or concurrent RPC collision",async()=>{
  const prior={...proposal,revision:1};
  const net=vi.fn().mockResolvedValueOnce(rows([{opportunity_id:"rfp-1",revision:1,record:prior}])).mockResolvedValueOnce(rows([])).mockResolvedValueOnce(Response.json({code:"40001"},{status:400}));
  vi.stubGlobal("fetch",net);
  expect((await serveProposalLifecycle(request(proposal),backend,access,now)).status).toBe(409);
  expect((await serveProposalLifecycle(request(proposal),backend,access,now)).status).toBe(409);
 });
 it("refuses mismatched write receipt",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(rows([])).mockResolvedValueOnce(Response.json({...proposal,revision:2})));
  expect((await serveProposalLifecycle(request(proposal),backend,access,now)).status).toBe(503);
 });
});

describe("independent authorized account shared read and ownership boundary",()=>{
 it("reads the same stored revision in independent sessions, rejects foreign owner change and stale revision",async()=>{
  const viewer={...access,actor:"second@example.invalid",account:"second-account"};
  let state:ProposalRecord|null=null;
  const net=vi.fn(async(input:unknown,init?:RequestInit)=>{
   const url=String(input);
   if(url.includes("/rpc/rfp_save_proposal")){
    const payload=JSON.parse(String(init?.body));
    if(payload.p_expected_revision!==(state?.revision??0))return Response.json({code:"40001"},{status:400});
    state=payload.p_record;
    return Response.json(state);
   }
   return rows(state?[{opportunity_id:state.opportunityId,revision:state.revision,record:state}]:[]);
  });
  vi.stubGlobal("fetch",net);
  const owned={...proposal,ownerId:access.account};
  const saved=await (await serveProposalLifecycle(request(owned),backend,access,now)).json();
  expect(saved.record.revision).toBe(1);
  const seen=await (await serveProposalLifecycle(request(undefined,undefined,viewer.account),backend,viewer,now)).json();
  expect(seen.records).toEqual([saved.record]);
  const denied=await serveProposalLifecycle(request({...saved.record,ownerId:viewer.account},undefined,viewer.account),backend,viewer,now);
  expect(denied.status).toBe(403);
  const stale=await serveProposalLifecycle(request(owned,undefined,viewer.account),backend,viewer,now);
  expect(stale.status).toBe(409);
  const final=await (await serveProposalLifecycle(request(undefined),backend,access,now)).json();
  expect(final.records).toEqual([saved.record]);
 });
});
