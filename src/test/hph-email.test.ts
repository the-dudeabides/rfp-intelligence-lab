import {describe,it,expect} from "vitest";
import {renderIndependentDigest, HPH_EMAIL_ORIGIN, opportunityEmailDetails} from "@/lib/hph-email";
import type {Opportunity,Registry} from "@/lib/registry-model";
const o:Opportunity={id:"RFP-FIXTURE-INTERNATIONAL",issuer:"Synthetic & issuer",scope:"Research program outcomes; prepare a research report and stakeholder workshops",notes:"Geography flag: International engagement\nPeriod of performance: March–November 2027\nPeriod source: https://example.com/rfp",url:"https://example.com/rfp",type:"RFP",deadline:"2027-01-22",budget:null,basis:"unknown",state:"Research",version:1};
const data:Registry={opportunities:[o],retrievedAt:"2026-12-26T12:00:00Z",qualification:[],runs:[],sources:[],activity:[],evidence:[],integrityIssues:[],writerMode:"paused",writable:false};
const base={date:"2026-12-26",summary:"One registered opportunity.",data,newRecords:[{id:o.id,title:"Source <title>"}],earlierRecords:[],holds:[]};
const parse=(html:string)=>new DOMParser().parseFromString(html,"text/html");
describe("HPH digest layout and geography parity",()=>{
 it("uses official brand assets and a bounded left-anchored email frame, distinct action/navigation buttons",()=>{
  const result=renderIndependentDigest(base);
  const doc=parse(result.html);
  const frame=doc.body.querySelector('div[dir="ltr"]')!;
  expect(frame.getAttribute("style")).toContain("max-width:664px");
  expect(frame.getAttribute("style")).toContain("margin:0;padding:0;text-align:left;float:none");
  const outer=frame.querySelector('table[align="left"][width="100%"]')!;
  expect(outer).toBeTruthy();
  expect(outer.getAttribute("style")).toContain("max-width:664px;margin:0;text-align:left;float:none;background:#f7f5ee");
  expect(outer.querySelector("td")?.getAttribute("align")).toBe("left");
  expect(outer.querySelector("td > table")?.getAttribute("style")).toContain("width:100%;margin:0;text-align:left;float:none");
  expect(doc.querySelector('table[align="center"]')).toBeNull();
  expect(result.html).not.toContain("margin:0 auto");
  expect(doc.body.getAttribute("style")).toContain("background:#ffffff");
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
 it("suppresses all unregistered candidates and their legacy summary in both MIME alternatives",()=>{
  const hold={issuer:"Held <issuer>",title:"Eligibility hold",deadline:"Unknown",budget:"Unknown",timeline:"Research required",description:"Unregistered scope",caveat:"Eligibility not verified.",source:"https://example.com/unregistered",international:true};
  const mixed=renderIndependentDigest({...base,summary:"Held <issuer> was not registered",holds:[hold]});
  const empty=renderIndependentDigest({...base,data:null,newRecords:[],summary:"Held <issuer> was not registered",holds:[hold]});
  for(const result of [mixed,empty]){
   const doc=parse(result.html);
   for(const forbidden of ["Held <issuer>","Eligibility hold","Unregistered scope","Not registered","https://example.com/unregistered"]){
    expect(doc.body.textContent).not.toContain(forbidden);
    expect(result.text).not.toContain(forbidden);
    expect(result.html).not.toContain("https://example.com/unregistered");
   }
   expect(result.text).toContain("Discovery or intake may be incomplete.");
  }
  expect(parse(mixed.html).querySelectorAll('a[href*="emailAction="]')).toHaveLength(4);
  expect(parse(empty.html).querySelector('a[href*="emailAction="]')).toBeNull();
  expect(empty.text).toContain("No newly registered opportunities are ready for review.");
 });
 it("formats zero and incomplete results with the same brand and rejects uncertain or duplicate IDs",()=>{
  const zero=renderIndependentDigest({...base,data:null,newRecords:[],summary:"No new eligible opportunities."});
  expect(zero.html).toContain("No new eligible opportunities.");
  expect(zero.html).not.toContain("emailAction=");
  expect(zero.html).toContain("hph-gear-180.png");
  expect(parse(zero.html).querySelector('div[dir="ltr"] > table[align="left"]')?.getAttribute("style")).toContain("max-width:664px");
  const partial=renderIndependentDigest({...base,data:null,newRecords:[],summary:"Discovery incomplete, not a confirmed zero-result search."});
  expect(partial.html).toContain("Discovery incomplete");
  expect(()=>renderIndependentDigest({...base,data:null})).toThrow();
  expect(()=>renderIndependentDigest({...base,earlierRecords:base.newRecords})).toThrow();
 });
});
