import {describe,it,expect} from "vitest";
import {renderIndependentDigest, HPH_EMAIL_ORIGIN, opportunityEmailDetails} from "@/lib/hph-email";
import type {Opportunity,Registry} from "@/lib/registry-model";
const o:Opportunity={id:"RFP-FIXTURE-INTERNATIONAL",issuer:"Synthetic & issuer",scope:"Research program outcomes; prepare a research report and stakeholder workshops",notes:"Geography flag: International engagement\nPeriod of performance: March–November 2027\nPeriod source: https://example.com/rfp",url:"https://example.com/rfp",type:"RFP",deadline:"2027-01-22",budget:null,basis:"unknown",state:"Research",version:1};
const data:Registry={opportunities:[o],retrievedAt:"2026-12-26T12:00:00Z",qualification:[],runs:[],sources:[],activity:[],evidence:[],integrityIssues:[],writerMode:"paused",writable:false};
const base={date:"2026-12-26",summary:"One registered opportunity.",data,newRecords:[{id:o.id,title:"Source <title>"}],earlierRecords:[],holds:[]};
const parse=(html:string)=>new DOMParser().parseFromString(html,"text/html");
describe("HPH digest layout and geography parity",()=>{
 it("uses official brand assets and centered email-safe tables, distinct action/navigation buttons",()=>{
  const result=renderIndependentDigest(base);
  const doc=parse(result.html);
  expect(doc.querySelector('table[align="center"][width="100%"]')).toBeTruthy();
  expect(doc.querySelector("img")?.getAttribute("src")).toBe(HPH_EMAIL_ORIGIN+"/brand/hph-gear-180.png");
  expect(result.html).toContain("border-bottom:3px solid #ccb00d");
  expect(result.html).toContain("background:#f7f5ee");
  expect(result.subject).toBe("RFP Intelligence Lab · Daily digest · 2026-12-26");
  expect(result.html).toContain("Source &lt;title&gt;");
  expect(doc.body.textContent).toContain("International");
  const buttons=[...doc.querySelectorAll("a")];
  for(const action of ["pursue","decline","archive","explore"]){
   const a=buttons.find(a=>new URL(a.href).searchParams.get("emailAction")===action);
   expect(a).toBeTruthy();
   expect(new URL(a!.href).searchParams.get("opportunityId")).toBe(o.id);
   expect(result.text).toContain(a!.href);
  }
  expect(buttons.find(a=>a.textContent==="View RFP")?.href).toBe(o.url);
  expect(buttons.find(a=>a.textContent==="Open opportunity in Lab")?.getAttribute("style")).toContain("display:block");
  expect(buttons.some(a=>a.textContent?.includes("Auto-Pursue"))).toBe(false);
  expect(result.html).not.toContain("View official source");
 });
 it("uses actual scope and roles, with timeline below budget, no invented details",()=>{
  const detail=opportunityEmailDetails(data,o);
  expect(detail.text.indexOf("Budget:")).toBeLessThan(detail.text.indexOf("Engagement timeline:"));
  expect(detail.text).toContain("March–November 2027");
  expect(detail.text).toMatch(/Darian as principal \+ \d+ delivery role/);
  expect(detail.text).toContain("Extended description");
  expect(detail.text).not.toContain("Stored fit:");
  expect(detail.text).not.toContain("Review status:");
 });
 it("for held candidates uses no decision or exact-ID links, even with untrusted source",()=>{
  const result=renderIndependentDigest({...base,data:null,newRecords:[],holds:[{issuer:"Held <issuer>",title:"Research",deadline:"Unknown",budget:"Unknown",timeline:"Research required",description:"Scope",caveat:"Eligibility not verified.",source:"javascript:alert(1)",international:true}]});
  const doc=parse(result.html);
  expect(doc.body.textContent).toContain("Not registered");
  expect(doc.body.textContent).toContain("Auto-Pursue");
  expect(doc.querySelector('a[href*="emailAction="]')).toBeNull();
  expect(doc.querySelector('a[href^="javascript:"]')).toBeNull();
  expect(doc.querySelector("issuer")).toBeNull();
  expect(result.text).toContain("Open RFP Lab: "+HPH_EMAIL_ORIGIN);
 });
 it("formats zero and incomplete results with the same brand and rejects uncertain or duplicate IDs",()=>{
  const zero=renderIndependentDigest({...base,data:null,newRecords:[],summary:"No new eligible opportunities."});
  expect(zero.html).toContain("No new eligible opportunities.");
  expect(zero.html).not.toContain("emailAction=");
  expect(zero.html).toContain("hph-gear-180.png");
  const partial=renderIndependentDigest({...base,data:null,newRecords:[],summary:"Discovery incomplete, not a confirmed zero-result search."});
  expect(partial.html).toContain("Discovery incomplete");
  expect(()=>renderIndependentDigest({...base,data:null})).toThrow();
  expect(()=>renderIndependentDigest({...base,earlierRecords:base.newRecords})).toThrow();
 });
});
