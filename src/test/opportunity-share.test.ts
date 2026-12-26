import { describe, expect, it, vi, afterEach } from "vitest";
import { registryConfig, PRODUCTION_DIGEST_RECIPIENTS } from "../lib/registry-config.server";
import { createMemoryDigestDeliveryAuthorityStore } from "../lib/digest-delivery-authority.server";
import { deliverShare, renderShareLetter, shareRecipient, sharingAvailable, shareOpportunity } from "../lib/opportunity-share.server";
import { registryGateway } from "../lib/registry-gateway.server";
import { registryHeaders } from "../lib/registry-integrity";
import { type Opportunity, type Registry } from "../lib/registry-model";

const origin="https://rfp-intelligence-lab.vercel.app";
const [josh,darian]=PRODUCTION_DIGEST_RECIPIENTS;
const env={RFP_APPLICATION_ORIGIN:origin,GOOGLE_REDIRECT_URI:origin+"/api/auth/google/callback",
 GOOGLE_CLIENT_ID:"test",GOOGLE_CLIENT_SECRET:"fixture",GOOGLE_SPREADSHEET_ID:"fixture",
 GOOGLE_ALLOWED_EMAILS:josh+","+darian+",other@example.com",RFP_DIGEST_FROM_EMAIL:josh,
 RFP_MAIL_REFRESH_TOKEN:"mail-fixture",RFP_REGISTRY_REFRESH_TOKEN:"sheets-fixture",
 RFP_SUPABASE_URL:"https://knlbupzwcehswsuaffpj.supabase.co",RFP_SUPABASE_SERVICE_ROLE_KEY:"fixture",RFP_WRITER_AUTHORITY_MODE:"supabase"};
const config=registryConfig(env)!;
const o:Opportunity={id:"RFP-FIXTURE",issuer:"Synthetic <issuer>",scope:"Planning & advisory",type:"RFP",
 deadline:"2027-02-01",budget:10000,basis:"Published",state:"Research",notes:"Internal note should not be disclosed",url:"https://example.com/rfp",version:1};
const data:Registry={retrievedAt:new Date().toISOString(),opportunities:[o],qualification:[],runs:[],sources:[],evidence:[],activity:[],writable:false,integrityIssues:[],writerMode:"paused"};
const makeLetter=(sender:string=josh)=>renderShareLetter(config,data,o,sender,"Look at this <test>");
const approval={purpose:"opportunity-share-v2" as const,recipient:darian,nonce:"12345678-abcd-4321-abcd-123456789012",id:o.id,sender:josh,note:"Look at this <test>",exp:Date.now()+300000,hash:"a".repeat(64)};

describe("two-way opportunity sharing",()=>{
 it("defaults to the other verified HPH account and supports self-testing, including read-only viewers",()=>{
  expect(shareRecipient(config,josh)).toBe(darian);
  expect(shareRecipient(config,darian)).toBe(josh);
  expect(shareRecipient(config,josh," "+josh.toUpperCase()+" ")).toBe(josh);
  expect(shareRecipient(config,darian,darian)).toBe(darian);
  for(const invalid of ["", "other@example.com", josh+","+darian, josh+"\r\nBcc: "+darian, null, [josh]]) {
    expect(shareRecipient(config,josh,invalid)).toBeNull();
  }
  expect(shareRecipient(config,"other@example.com",josh)).toBeNull();
  expect(shareRecipient(config,"other@example.com")).toBeNull();
  expect(shareRecipient({...config,allowed:[josh]},josh)).toBeNull();
  expect(sharingAvailable(config,env,josh)).toBe(true);
  expect(sharingAvailable(config,env,darian)).toBe(true);
  expect(sharingAvailable({...config,origin:"https://preview.example.com"},env,josh)).toBe(false);
  expect(sharingAvailable(config,{...env,RFP_MAIL_REFRESH_TOKEN:"sheets-fixture"},josh)).toBe(false);
 });
 it("shows actual sender, recipient, canonical explore link, budget, note and escaped content",()=>{
  const a=makeLetter(), b=makeLetter(darian);
  expect(a.to).toEqual([darian]);expect(b.to).toEqual([josh]);
  expect(renderShareLetter(config,data,o,josh,"Self-test",josh).to).toEqual([josh]);
  expect(renderShareLetter(config,data,o,darian,"Self-test",darian).to).toEqual([darian]);
  expect(()=>renderShareLetter(config,data,o,josh,"","other@example.com")).toThrow("Share audience unavailable");
  expect(b.from).toBe(josh);expect(b.subject).toContain("shared by Darian");
  expect(b.text).toContain("Personal note from Darian");
  expect(b.text).not.toContain("Shared by:");
  expect(a.text).toContain("Look at this <test>");
  expect(a.text).toContain("opportunityId=RFP-FIXTURE&emailAction=explore");
  expect(a.html).toContain("&lt;test&gt;");expect(a.html).not.toContain("<test>");
  expect(a.text).not.toContain(o.notes);
  expect(a.text).not.toContain("Stored fit:");
  expect(a.text).not.toContain("Review status:");
  expect(a.html).not.toContain("Shared by:");
  expect(a.html).not.toContain("Stored fit:");
  expect(a.html).not.toContain("Review status:");
  expect(a.text).toContain("View RFP: https://example.com/rfp");
 });
 it("uses the existing HPH logo, colors, typography, and action styling without changing the decision link",()=>{
  const branded=makeLetter();
  expect(branded.text).toContain("Helping People Help | RFP Intelligence Lab");
  expect(branded.html).toContain('src="'+origin+'/brand/hph-gear-180.png"');
  expect(branded.html).toContain('alt="Helping People Help"');
  expect(branded.html).toContain("Helping People Help | RFP Intelligence Lab");
  expect(branded.html).toContain("font-family:Lato,Helvetica Neue,Arial,sans-serif");
  expect(branded.html).toContain("border-bottom:3px solid #ccb00d");
  expect(branded.html).toContain("background:#141414;color:#ffffff");
  expect(branded.html).toContain("background:#f7f5ee");
  expect(branded.html).toContain('href="'+origin+'/?opportunityId=RFP-FIXTURE&amp;emailAction=explore"');
  expect(branded.html).toMatch(/href="https:\/\/example\.com\/rfp" style="[^"]*">View RFP<\/a>/);
  expect(branded.html).toMatch(/href="[^"]*emailAction=explore" style="[^"]*">Open opportunity in Lab<\/a>/);
  expect(branded.html).not.toContain(">Official source</a>");
  expect(branded.html).not.toContain("emailAction=shortlist");
  expect(branded.html).toContain("emailAction=decline");
  expect(branded.html).toContain("emailAction=pursue");
  expect(branded.html).toContain("emailAction=archive");
  expect(branded.html).not.toContain("emailAction=auto");
  expect(branded.html).toContain("Auto-Pursue (not available)");
  expect(branded.html).toContain("Engagement timeline");
 });
 it("omits the RFP button when the official URL is absent or unsafe",()=>{
  for(const url of ["", "javascript:alert(1)"]){
   const letter=renderShareLetter(config,data,{...o,url},josh,"");
   expect(letter.html).toContain("Open opportunity in Lab");
   expect(letter.html).not.toContain(">View RFP</a>");
   expect(letter.text).not.toContain("View RFP:");
  }
 });
 it("records a verified share and suppresses replay in the isolated mail namespace",async()=>{
  const store=createMemoryDigestDeliveryAuthorityStore();
  const provider={send:vi.fn(async()=>"provider-id"),confirm:vi.fn(async()=>{})};
  expect(await deliverShare(store,provider,makeLetter(),approval,()=>true)).toBe("sent");
  expect(await deliverShare(store,provider,makeLetter(),approval,()=>true)).toBe("sent");
  expect(provider.send).toHaveBeenCalledTimes(1);
  expect(provider.confirm).toHaveBeenCalledTimes(2);
 });
 it("delivers the approved self-test destination and rejects an inconsistent envelope",async()=>{
  const store=createMemoryDigestDeliveryAuthorityStore();
  const provider={send:vi.fn(async()=>"self-test-id"),confirm:vi.fn(async()=>{})};
  const self={...approval,recipient:josh};
  const letter=renderShareLetter(config,data,o,josh,"Self-test",josh);
  expect(await deliverShare(store,provider,makeLetter(),self,()=>true)).toBe("uncertain");
  expect(provider.send).not.toHaveBeenCalled();
  expect(await deliverShare(store,provider,letter,self,()=>true)).toBe("sent");
  expect(provider.send).toHaveBeenCalledOnce();
  expect(provider.send).toHaveBeenCalledWith(expect.objectContaining({to:[josh]}),self.hash);
  expect(await deliverShare(store,provider,letter,self,()=>true)).toBe("sent");
  expect(provider.send).toHaveBeenCalledOnce();
 });
 it("quarantines ambiguous delivery and never retries the same approval",async()=>{
  const store=createMemoryDigestDeliveryAuthorityStore();
  const provider={send:vi.fn(async()=>"provider-id"),confirm:vi.fn(async()=>{throw Error("unverified");})};
  expect(await deliverShare(store,provider,makeLetter(),approval,()=>true)).toBe("uncertain");
  expect(await deliverShare(store,provider,makeLetter(),approval,()=>true)).toBe("uncertain");
  expect(provider.send).toHaveBeenCalledTimes(1);
 });
});

afterEach(()=>vi.unstubAllGlobals());

describe("preview must precede approval",()=>{
 const session={email:josh,token:"viewer-fixture",exp:Date.now()+300000};
 const previewBody={phase:"preview",id:o.id,note:"For review"};
 function snapshot(scope=o.scope) {
  return Response.json({valueRanges:[
   {values:[registryHeaders.opportunities,[o.id,o.issuer,scope,o.type,o.deadline,o.budget,o.basis,o.state,o.notes,o.url,o.version]]},
   {values:[registryHeaders.qualification]}, {values:[registryHeaders.runs]}, {values:[registryHeaders.sources]},
   {values:[registryHeaders.activity,[o.id,1,"Imported","RUN-1"]]}, {values:[registryHeaders.evidence]}
  ]});
 }
 it("rejects unsigned send, GET, unverified and cross-origin requests without network",async()=>{
  const spy=vi.fn();vi.stubGlobal("fetch",spy);
  const codec={seal:vi.fn(async()=>"sealed"),open:vi.fn(async()=>null)};
  expect((await shareOpportunity(config,env,session,{phase:"send",approval:"forged"},codec)).status).toBe(409);
  expect((await registryGateway(new Request(origin+"/api/registry/share"),env))?.status).toBe(405);
  expect((await registryGateway(new Request(origin+"/api/registry/share",{method:"POST",headers:{origin}}),env))?.status).toBe(401);
  expect((await registryGateway(new Request(origin+"/api/registry/share",{method:"POST",headers:{origin:"https://example.com"}}),env))?.status).toBe(403);
  expect(spy).not.toHaveBeenCalled();
 });
 it("rejects invalid or unauthorized recipients and a send recipient override before registry read",async()=>{
  const spy=vi.fn();vi.stubGlobal("fetch",spy);
  const codec={seal:vi.fn(async()=>"sealed"),open:vi.fn(async()=>null)};
  for (const recipient of ["", "not-an-email", "other@example.com", darian+","+josh, darian+"\r\nBcc: "+josh]) {
    expect((await shareOpportunity(config,env,session,{...previewBody,recipient},codec)).status).toBe(400);
  }
  expect((await shareOpportunity(config,env,session,{phase:"send",approval:"sealed",recipient:josh},codec)).status).toBe(400);
  expect(spy).not.toHaveBeenCalled();
  expect(codec.seal).not.toHaveBeenCalled();
  expect(codec.open).not.toHaveBeenCalled();
 });
 it("generates a self-test preview and seals its exact recipient; a changed sealed recipient cannot dispatch",async()=>{
  const fetchMock=vi.fn().mockImplementation(async()=>snapshot());
  vi.stubGlobal("fetch",fetchMock);
  let captured: Record<string,unknown>={};
  const codec={seal:async(v:unknown)=>{captured=v as Record<string,unknown>;return "sealed";},open:async()=>({...captured,recipient:darian})};
  const result=await shareOpportunity(config,env,session,{...previewBody,recipient:" "+josh.toUpperCase()+" "},codec);
  expect(result.status).toBe(200);
  expect((await result.json()).to).toBe(josh);
  expect(captured).toMatchObject({purpose:"opportunity-share-v2",sender:josh,recipient:josh,version:1,decisionRun:null,tokens:{Pursue:"sealed",Decline:"sealed",Archive:"sealed"}});
  expect((await shareOpportunity(config,env,session,{phase:"send",approval:"sealed"},codec)).status).toBe(409);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const darianPreview=await shareOpportunity(config,env,{...session,email:darian},{...previewBody,recipient:darian},codec);
  expect((await darianPreview.json()).to).toBe(darian);
  expect(captured).toMatchObject({sender:darian,recipient:darian});
 });
 it("preview is read-only and changed canonical content invalidates approval",async()=>{
  const fetchMock=vi.fn().mockImplementationOnce(async()=>snapshot()).mockImplementationOnce(async()=>snapshot("Changed scope"));
  vi.stubGlobal("fetch",fetchMock);
  let captured:unknown;
  const codec={seal:async(v:unknown)=>{captured=v;return "sealed";},open:async()=>captured};
  const result=await shareOpportunity(config,env,session,previewBody,codec);
  expect(result.status).toBe(200);
  const body=await result.json();
  expect(body.to).toBe(darian);expect(body.approval).toBe("sealed");
  expect(body.text).toContain("For review");expect(body.text).toContain("/api/registry/email-decision?token=");expect(body.text).toContain("Click a decision to record it and open the Lab");expect(body.text).not.toContain("Sign in and confirm in the Lab");expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(String(fetchMock.mock.calls[0]![0])).toContain("values:batchGet");
  expect((await shareOpportunity(config,env,session,{phase:"send",approval:body.approval},codec)).status).toBe(409);
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
});

describe("recipient-bound share links",()=>{
 it("renders all three distinct sealed actions in the HTML and text while nondecision buttons stay read-only",()=>{
  const letter=renderShareLetter(config,data,o,josh,"",darian,{Pursue:"pursue-token",Decline:"decline-token",Archive:"archive-token"});
  for(const token of ["pursue-token","decline-token","archive-token"]){
   expect(letter.html).toContain(origin+"/api/registry/email-decision?token="+token);
   expect(letter.text).toContain(origin+"/api/registry/email-decision?token="+token);
  }
  expect(letter.html).toContain("opportunityId=RFP-FIXTURE&amp;emailAction=explore");
  expect(letter.html).toContain("View RFP");
  expect(letter.html).toContain("Auto-Pursue (not available)");
  expect(letter.html).not.toContain("Sign in and confirm in the Lab");
 });
});
