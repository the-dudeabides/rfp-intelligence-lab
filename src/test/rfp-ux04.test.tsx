import {describe,it,expect} from "vitest";
import {generateKeyPair,SignJWT,exportJWK,createLocalJWKSet} from "jose";
import {projectHubSnapshot,verifyHubSnapshotAssertion,hubSnapshotGateway} from "@/lib/rfp-hub-snapshot.server";
const h=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
describe("read-only Hub snapshot",()=>{
 it("projects only presentation fields and preserves reported budget provenance",()=>{
  const s=projectHubSnapshot([h,["RFP-ALPHARETTA-27-104","City of Alpharetta","AI","RFP","2027-01-07 10:00 ET","","unknown","Research","private note","https://example.org",1]],
   [["ID","Version","Event","Run"],["RFP-ALPHARETTA-27-104",1,'Budget report:{"amount":125000,"note":"private source note"}',"BUDGET-1"]],new Date("2026-12-24T12:00:00Z"));
  expect(s.items).toEqual([{id:"RFP-ALPHARETTA-27-104",budget:"$125K (reported)",deadline:"1/7/27 7:00 AM PT",timeframe:"Research required",disposition:"Awaiting your decision",retrievedAt:"2026-12-24T12:00:00.000Z"}]);
  const changed=projectHubSnapshot([h,["RFP-ALPHARETTA-27-104","City of Alpharetta","AI assessment","RFP","2027-01-07 10:00 ET",100000,"ceiling 100000","Research","","https://example.org",2]],
   [["ID","Version","Event","Run"],["RFP-ALPHARETTA-27-104",1,'Budget report:{"amount":125000,"note":"private source note"}',"BUDGET-1"],["RFP-ALPHARETTA-27-104",2,"APP:Pursue","APP-1"],["RFP-ALPHARETTA-27-104",2,'TIMEFRAME:{"status":"confirmed","period":"6 months","evidence":"private timeframe evidence","sourceUrl":"https://example.org/private"}',"TIMEFRAME-1"]],new Date("2026-12-24T12:00:00Z"));
  expect(changed.items[0]?.budget).toBe("$125K (reported)");
  expect(changed.items[0]?.disposition).toBe("Active opportunities");
  expect(changed.items[0]?.timeframe).toBe("6 months (confirmed by reviewer)");
  expect(JSON.stringify(changed)).not.toContain("private timeframe evidence");
  expect(JSON.stringify(changed)).not.toContain("example.org/private");
  expect(JSON.stringify(changed)).not.toContain("private source note");

  expect(JSON.stringify(s)).not.toContain("private");
 });
 it("rejects untrusted audience, identity, and expired assertions",async()=>{
  const {privateKey,publicKey}=await generateKeyPair("EdDSA");
  const jwk=await exportJWK(publicKey);const keys=createLocalJWKSet({keys:[{...jwk,kid:"test",alg:"EdDSA"}]});
  const token=async(aud:string,exp:string,sub="josh.hirsch@gmail.com")=>new SignJWT({provider:"auth0"}).setProtectedHeader({alg:"EdDSA",kid:"test"})
   .setIssuer("https://hph-command-hub.vercel.app").setAudience(aud).setSubject(sub).setJti("test").setIssuedAt().setExpirationTime(exp).sign(privateKey);
  const allowed=["josh.hirsch@gmail.com"];
  expect(await verifyHubSnapshotAssertion(await token("rfp-registry-snapshot","30s"),allowed,keys)).toBe(allowed[0]);
  await expect(verifyHubSnapshotAssertion(await token("other","30s"),allowed,keys)).rejects.toThrow();
  await expect(verifyHubSnapshotAssertion(await token("rfp-registry-snapshot","-1s"),allowed,keys)).rejects.toThrow();
  await expect(verifyHubSnapshotAssertion(await token("rfp-registry-snapshot","30s","other@example.org"),allowed,keys)).rejects.toThrow();
 });
 it("never serves a snapshot from a different origin or GET",async()=>{
  const r=await hubSnapshotGateway(new Request("https://other.example/api/hub/rfp-snapshot"),{});
  expect(r?.status).toBe(405);
 });
});

import {render,screen,cleanup} from "@testing-library/react";
import {afterEach,vi} from "vitest";
import {OpportunityReviewCard} from "@/components/opportunity-review-card";
import {budgetDisplay} from "@/lib/opportunity-review";
import type {Opportunity,Registry} from "@/lib/registry-model";
afterEach(cleanup);
it("labels the unavailable Lawyering posting and unverified Shasta ceiling",()=>{
 const o:Opportunity={id:"RFP-LAWYERING-202611-STRATEGY",issuer:"The Lawyering Project",scope:"Strategic planning",type:"RFP",deadline:"2026-12-18",budget:null,basis:"unknown",state:"Research",notes:"",url:"https://example.org",version:1};
 const data:Registry={retrievedAt:"2026-12-24T00:00:00Z",opportunities:[o],qualification:[],runs:[],sources:[],activity:[],evidence:[],writable:false,integrityIssues:[],writerMode:"intelligence"};
 render(<OpportunityReviewCard opportunity={o} data={data} onDecision={vi.fn()} onBudget={vi.fn()} onNote={vi.fn()} busy={false}/>);
 expect(screen.queryByRole("link",{name:"RFP Review"})).toBeNull();
 expect(screen.getByText(/Solicitation unavailable/)).toBeTruthy();
 expect(budgetDisplay({...o,id:"RFP-SHASTA-27-12",budget:40000,basis:"ceiling USD per year, optional renewals"},[])).toContain("issuer unverified");
});
