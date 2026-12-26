import {describe,it,expect} from "vitest";
import {renderIndependentDigest, HPH_EMAIL_ORIGIN, opportunityEmailDetails, orderDigestRecords, digestStrategicFit} from "@/lib/hph-email";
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

describe("OPS-04B compact header and ordering",()=>{
 it("puts the Lab link immediately below the single header and strips all test metadata and decision helper copy",()=>{
  const result=renderIndependentDigest({...base,test:true,summary:"Layout test (existing records); not a new scheduled discovery report."});
  const doc=parse(result.html);
  expect(doc.querySelectorAll("h1")).toHaveLength(1);
  expect(doc.querySelector("h1")?.textContent).toBe("RFP Intelligence Lab · Daily digest");
  expect(doc.querySelector("a")?.textContent).toBe("Open RFP Lab");
  expect(result.text.startsWith("RFP Intelligence Lab · Daily digest\n\nOpen RFP Lab:")).toBe(true);
  for(const v of ["Helping People Help | RFP Intelligence Lab","Layout test (existing records)","Sign in and confirm in the Lab","Auto-Pursue is not available.","not a new scheduled discovery report"]){
   expect(doc.body.textContent).not.toContain(v);expect(result.text).not.toContain(v);
  }
  expect(result.subject).toContain("test");
 });
 it("orders across discovery batches: urgent, supported fit, deadline, published budget, unknown deadline, stable ID",()=>{
  const make=(suffix:string,deadline:string,budget:number|null=null):Opportunity=>({...o,id:"RFP-"+suffix,issuer:suffix,deadline,budget,basis:budget?"fixed USD":"unknown"});
  const records=[make("UNKNOWN","Unknown"),make("LOW","2027-01-04"),make("URGENT","2026-12-29"),make("HIGH","2027-02-01"),make("BUDGET-A","2027-01-10",1000),make("BUDGET-B","2027-01-10",2000),make("STRONG-ROLLING","Rolling")];
  const qualifications=[["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"],
  ["RFP-HIGH","LAB-US-01 v0.2","PASS","85","90","95","PRIORITY",""],
  ["RFP-STRONG-ROLLING","LAB-US-01 v0.2","PASS","80","85","95","STRONG",""]];
  const registry={...data,opportunities:records,qualification:qualifications};
  const refs=records.map(x=>({id:x.id}));
  const expected=["RFP-URGENT","RFP-HIGH","RFP-STRONG-ROLLING","RFP-BUDGET-B","RFP-BUDGET-A","RFP-LOW","RFP-UNKNOWN"];
  expect(orderDigestRecords(registry,refs,base.date).map(x=>x.id)).toEqual(expected);
  expect(orderDigestRecords(registry,[...refs].reverse(),base.date).map(x=>x.id)).toEqual(expected);
  const result=renderIndependentDigest({...base,data:registry,newRecords:refs.slice(0,3),earlierRecords:refs.slice(3)});
  expect([...parse(result.html).querySelectorAll("h2")].map(el=>"RFP-"+el.textContent)).toEqual(expected);
  expect(result.text).not.toContain("Newly registered from earlier discovery");
 });
 it("is transitive for timed and date-only cutoffs on the same date",()=>{
  const sameDay=[{...o,id:"RFP-LATE",deadline:"2027-01-03 4:00 PM ET"},{...o,id:"RFP-UNKNOWN-TIME",deadline:"2027-01-03"},{...o,id:"RFP-EARLY",deadline:"2027-01-03 8:00 AM ET"}];
  const refs=sameDay.map(x=>({id:x.id})),registry={...data,opportunities:sameDay};
  const expected=["RFP-EARLY","RFP-LATE","RFP-UNKNOWN-TIME"];
  expect(orderDigestRecords(registry,refs,base.date).map(x=>x.id)).toEqual(expected);
  expect(orderDigestRecords(registry,[...refs].reverse(),base.date).map(x=>x.id)).toEqual(expected);
 });
 it("keeps a truthful incomplete status after the Lab banner even when there are cards",()=>{
  const result=renderIndependentDigest({...base,summary:"Discovery incomplete; intake failed for some leads."});
  expect(result.text).toContain("Discovery or intake may be incomplete.");
  expect(result.text.indexOf("Open RFP Lab")).toBeLessThan(result.text.indexOf("Discovery or intake may be incomplete."));
 });
});

describe("OPS-04B strategic fit display",()=>{
 const header=["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"];
 const cases=[
  {label:"High Fit",row:["PASS","85","95","90","PRIORITY"]},
  {label:"High Fit",row:["PASS","70","90","80","STRONG"]},
  {label:"Moderate Fit",row:["PASS","50","60","90","RESEARCH"]},
  {label:"Moderate Fit (provisional)",row:["PASS","65","80","85","RESEARCH"]},
  {label:"Low Fit",row:["PASS","30","40","90","LOW PRIORITY"]},
  {label:"Low Fit (provisional)",row:["PASS","45","55","90","LOW PRIORITY"]},
  {label:"Requires Verification",row:["UNKNOWN","72","92","80","RESEARCH"]},
  {label:"Requires Verification",row:["PASS","45","80","65","RESEARCH"]},
  {label:"Requires Verification",row:["PASS","85","90","95","RESEARCH"]},
  {label:"Requires Verification",row:["PASS","","90","95","STRONG"]},
  {label:"Does Not Meet Criteria",row:["FAIL","20","95","25","NO-BID"]},
 ];
 it.each(cases)("renders $label using the canonical qualification in both alternatives",({label,row})=>{
  const registry={...data,opportunities:[{...o,scope:"Consulting services"}],qualification:[header,[o.id,"LAB-US-01 v0.2",...row,""]]};
  expect(digestStrategicFit(registry,o.id)).toBe(label);
  const result=renderIndependentDigest({...base,data:registry});
  const doc=parse(result.html);
  expect([...doc.querySelectorAll("span")].some(el=>el.textContent===label)).toBe(true);
  expect(result.text.split("\n\n")).toContain(label);
  expect([...doc.querySelectorAll("span")].some(el=>el.textContent==="Registered")).toBe(false);
  expect(result.text.split("\n\n")).not.toContain("Registered");
 });
 it("preserves unscored registered records and never infers fit from text, state or alternate profiles",()=>{
  const registry={...data,opportunities:[{...o,state:"Qualified",scope:"High fit (no documented deliverables)"}],qualification:[header,[o.id,"Other profile","PASS","90","90","100","PRIORITY",""]]};
  const result=renderIndependentDigest({...base,data:registry});
  expect(digestStrategicFit(registry,o.id)).toBe("Requires Verification");
  expect(result.text.split("\n\n")).toContain("Requires Verification");
  expect(parse(result.html).querySelectorAll("h2")).toHaveLength(1);
  expect(result.html).toContain("emailAction=pursue");
  expect(renderIndependentDigest({...base,data:null,newRecords:[],summary:"No new opportunities."}).text).not.toContain("Requires Verification");
 });
});

it("shows the scope-fit signal and unverified qualification together in both MIME alternatives",()=>{
 const registry={...data,opportunities:[{...o,scope:"AI strategy and implementation"}]};
 const result=renderIndependentDigest({...base,data:registry});
 expect(result.text.split("\n\n")).toContain("High Fit · Requires Verification");
 expect([...parse(result.html).querySelectorAll("span")].some(el=>el.textContent==="High Fit · Requires Verification")).toBe(true);
 expect(result.text).not.toContain("Registered");
});
