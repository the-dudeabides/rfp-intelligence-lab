import {afterEach,describe,expect,it,vi} from "vitest";
import {serveProposalLifecycle} from "@/lib/proposal-lifecycle.server";
import {emptyProposal} from "@/lib/proposal-lifecycle";
import {readProposalExtras} from "@/lib/proposal-lifecycle-details";
const backend={supabaseUrl:"https://example.invalid",supabaseServiceKey:"fixture"};
const access={actor:"fixture@example.invalid",account:"fixture-account",canWrite:true,canonicalIds:new Set(["fixture-rfp"])};
const now=new Date("2026-12-31T17:00:00Z"),today="2026-12-31";
const base={...emptyProposal("fixture-rfp"),revision:1,status:"submitted" as const,submittedOn:"2026-12-16"};
const detail={opportunityId:base.opportunityId,baseRevision:1,stage:"awaiting-decision" as const,submissionMethod:"email" as const,proposalDocumentUrl:null};
const next={...base,revision:2};
const nextDetail={...detail,baseRevision:2,stage:"shortlisted" as const};
const request=(body?:unknown,account=access.account)=>new Request("https://lab.example.invalid/api/registry/proposals",{method:body===undefined?"GET":"POST",headers:{"X-RFP-Preference-Account":account,origin:"https://lab.example.invalid","Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const rows=(data:unknown[])=>Response.json(data,{headers:{"Content-Range":data.length?"0-"+(data.length-1)+"/"+data.length:"*/0"}});
const baseRows=()=>rows([{opportunity_id:base.opportunityId,revision:1,record:base}]);
const sideRows=(d=detail)=>rows([{opportunity_id:base.opportunityId,base_revision:d.baseRevision,details:d}]);
const hook=(side=detail,receipt:unknown={record:next,details:nextDetail})=>{
 const net=vi.fn().mockImplementation((url:URL)=>{
  if(url.pathname.endsWith("/rfp_proposal_lifecycle"))return Promise.resolve(baseRows());
  if(url.pathname.endsWith("/rfp_proposal_details"))return Promise.resolve(sideRows(side));
  if(url.pathname.endsWith("/rfp_proposal_verified_history"))return Promise.resolve(rows([]));
  return Promise.resolve(Response.json(receipt));
 });vi.stubGlobal("fetch",net);return net;
};
afterEach(()=>vi.unstubAllGlobals());
describe("UX24 v2 authenticated gateway contract",()=>{
 it("reads complete revision-bound sidecar and verified history without writes",async()=>{
  const net=hook();const res=await serveProposalLifecycle(request(),backend,access,now,true);expect(res.status).toBe(200);
  const body=await res.json();expect(readProposalExtras(body,body.records,today)?.get(base.opportunityId)).toEqual({opportunityId:base.opportunityId,details:detail,history:[]});
  expect(net.mock.calls.every(([url])=>!String(url).includes("/rpc/"))).toBe(true);
 });
 it("uses a single atomic v2 RPC with exact actor, expected revision and receipt",async()=>{
  const net=hook();const res=await serveProposalLifecycle(request({record:base,details:nextDetail}),backend,access,now,true);
  expect(res.status).toBe(200);expect(await res.json()).toEqual({record:next,details:nextDetail});
  expect(net.mock.calls.filter(([u])=>String(u).includes("/rpc/"))).toHaveLength(1);
  const call=net.mock.calls.at(-1)!;expect(String(call[0])).toContain("/rpc/rfp_save_proposal_details_v2");
  expect(JSON.parse(call[1].body)).toEqual({p_opportunity_id:base.opportunityId,p_expected_revision:1,p_record:next,p_details:nextDetail,p_actor:access.actor});
 });
 it("carries existing sidecar on base status transition rather than creating staleness",async()=>{
  const proposed={...base,status:"won" as const,resolvedOn:today},saved={...proposed,revision:2};
  const carried={...detail,baseRevision:2,stage:"won"};
  const net=hook(detail,{record:saved,details:carried});
  expect((await serveProposalLifecycle(request(proposed),backend,access,now,true)).status).toBe(200);
  expect(JSON.parse(net.mock.calls.at(-1)![1].body).p_details).toEqual(carried);
 });
 it("fails closed for stale sidecar, read-only, mismatched account and disabled v2",async()=>{
  const net=hook({...detail,baseRevision:2});
  expect((await serveProposalLifecycle(request(),backend,access,now,true)).status).toBe(503);
  expect((await serveProposalLifecycle(request({record:base,details:nextDetail}),backend,access,now,true)).status).toBe(503);
  expect((await serveProposalLifecycle(request({record:base,details:nextDetail}),backend,{...access,canWrite:false},now,true)).status).toBe(403);
  expect((await serveProposalLifecycle(request({record:base,details:nextDetail},"other"),backend,access,now,true)).status).toBe(403);
  expect((await serveProposalLifecycle(request({record:base,details:nextDetail}),backend,access,now,false)).status).toBe(400);
  expect(net.mock.calls.every(([url])=>!String(url).includes("/rpc/"))).toBe(true);
 });
 it("rejects incorrect save receipt and invented history fields",async()=>{
  const net=hook(detail,{record:next,details:{...nextDetail,baseRevision:3}});
  expect((await serveProposalLifecycle(request({record:base,details:nextDetail}),backend,access,now,true)).status).toBe(503);
  expect((await serveProposalLifecycle(request({record:base,details:nextDetail,history:[]}),backend,access,now,true)).status).toBe(400);
  expect(net.mock.calls.filter(([u])=>String(u).includes("/rpc/"))).toHaveLength(1);
 });
});
