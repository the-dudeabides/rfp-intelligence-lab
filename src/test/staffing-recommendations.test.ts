import { describe, expect,it } from "vitest";
import { recommendStaffing, PRINCIPAL_LABEL } from "@/lib/staffing-recommendations";
import { reviewStaffing, budgetEvent } from "@/lib/opportunity-review";
import type { Opportunity } from "@/lib/registry-model";
const opportunity=(scope:string,budget:number|null,basis:string):Opportunity=>({id:"RFP-TEST",issuer:"Sample",scope,budget,basis,type:"RFP",state:"Research",notes:"",deadline:"2027-01-19",url:"https://example.org/notice",version:1});
describe("project-specific lean staffing",()=>{
 it("recommends two overlapping responsibilities for the PFS range, not a generic lead or OD role",()=>{
  const o=opportunity("Communications, Marketing & Engagement Planning Consultant (RFP). Develop an organizational messaging framework and a three-year communications, marketing and engagement plan with the internal team. Scope includes stakeholder input, audience-specific messaging and practical implementation recommendations.",18000,"range USD 15000–18000 anticipated total project budget");
  const p=reviewStaffing(o,[]);
  expect(p.budget).toEqual({amount:15000,basis:"range"});
  expect(p.roles.map(r=>r.skill)).toEqual(["project management","marketing communications"]);
  expect(p.roles[0]!.label).toBe(PRINCIPAL_LABEL);
  expect(p.roles[1]!.duties).toMatch(/messaging/i);
  expect(p.roles[0]!.duties).toMatch(/stakeholder input/i);
  expect(p.roles.every(r=>r.label!=="Project lead")).toBe(true);
 });
 it("honors reported budgets, uses lower bound, and regenerates without any mutation",()=>{
  const o=opportunity("Salesforce integration, data governance, stakeholder engagement, training and fundraising strategy",150000,"ceiling USD 150000");
  const initial=reviewStaffing(o,[]);
  const activity=[["ID","Version","Event","Run"],[o.id,"1",budgetEvent({amount:9000,note:"Confirmed by issuer"}),"BUDGET-test"]];
  const before=JSON.stringify({o,activity});
  const revised=reviewStaffing(o,activity);
  expect(initial.roles.length).toBeGreaterThan(1);
  expect(revised.roles.length).toBeGreaterThanOrEqual(2);
  expect(revised.roles.length).toBeLessThanOrEqual(3);
  expect(revised.budget).toEqual({amount:9000,basis:"reported"});
  expect(revised.roles[1]!.duties).toMatch(/salesforce/i);
  expect(JSON.stringify({o,activity})).toBe(before);
 });
 it("does not pad small, unknown or high budgets with redundant roles",()=>{
  for(const amount of [null,10000,25000,100000,5000000]) {
   const p=recommendStaffing("Website redesign and implementation roadmap",{amount,basis:amount===null?"unknown":"published"});
   expect(p.roles).toHaveLength(2);
   expect(p.roles[0]!.label).toBe(PRINCIPAL_LABEL);
  }
  const restricted=recommendStaffing("individual consultant only: AI assessment, governance, stakeholder input, coaching",{amount:100000,basis:"published"});
  expect(restricted.roles).toHaveLength(2);expect(restricted.eligibilityWarning).toBe(true);
 });
 it("recognizes distinct domains and avoids false specialties",()=>{
  const unknown={amount:null,basis:"unknown" as const};
  const scopes=[["Rural health project evaluation","evaluation"],["RFQ – data and Salesforce services","technology consulting"],["Brand, marketing, communications and digital engagement strategy","marketing communications"],["Sports leadership digital content and educational resource development","marketing communications"],["Strategic and operational planning","strategic planning"],["AI governance and training","artificial intelligence"],["Mediator Pathways competency development and succession framework","organizational development"],["Project procurement consulting framework","technology consulting"]];
  for(const [scope,skill] of scopes){
   const p=recommendStaffing(scope!,unknown);
   expect(p.roles[1]?.skill).toBe(skill);
   expect(p.roles[0]?.label).toBe(PRINCIPAL_LABEL);
   expect(p.roles.length).toBeLessThanOrEqual(3);
   expect(p.provisional).toBe(true);
   expect(p.roles.every(r=>r.duties.length<=600&&r.label.length<=150)).toBe(true);
  }
  expect(recommendStaffing("Professional services",unknown).roles.map(r=>r.label)).toEqual([PRINCIPAL_LABEL,"Delivery specialist (scope to confirm)"]);
  expect(recommendStaffing("Website redesign",unknown).roles[1]?.label).toMatch(/website/i);
 });
 it("allows a genuinely multi-disciplinary team without a fixed ceiling and keeps small projects lean",()=>{
  const plan=(scope:string,amount:number)=>recommendStaffing(scope,{amount,basis:"published"});
  const complex="Implement Salesforce CRM. Develop a data governance and catalog framework. Deliver website redesign. Conduct cybersecurity audit. Develop AI strategy and readiness assessment. Lead program evaluation with outcome indicators. Develop a fundraising strategy.";
  const large=plan(complex,150000);
  expect(large.roles.length).toBeGreaterThan(4);
  expect(large.roles.map(r=>r.label).join(" ")).toMatch(/Salesforce/);
  expect(large.roles.map(r=>r.label).join(" ")).toMatch(/Data governance/);
  expect(large.roles.map(r=>r.label).join(" ")).toMatch(/Cybersecurity/);
  const small=plan(complex,10000);
  expect(small.roles.length).toBeLessThan(large.roles.length);
  expect(small.commercialReview).toBe(true);
  expect(small.provisional).toBe(true);
  expect(small.roles.flatMap(r=>r.duties).join(" ")).toMatch(/cybersecurity/i);
  expect(plan("Website redesign and implementation roadmap",10000000).roles.length).toBe(2);
  expect(plan("Develop a communications and messaging plan with stakeholder input.",10000).roles.length).toBe(2);
  for(const amount of [9999,10000,10001,24999,25000,25001])expect(plan(complex,amount).roles.length).toBeGreaterThanOrEqual(2);
 });
 it("may retain different technical specialists even with the same directory competency",()=>{
  const high=recommendStaffing("Configure Salesforce CRM. Develop data governance framework. Conduct cybersecurity audit. Build a website redesign.",{amount:250000,basis:"published"});
  expect(high.roles.filter(r=>r.skill==="technology consulting").length).toBeGreaterThan(1);
  expect(high.roles.length).toBeGreaterThan(4);
  const narrow=recommendStaffing("Salesforce CRM systems integration and CRM data migration",{amount:250000,basis:"published"});
  expect(narrow.roles.length).toBe(2);
  const hacia=recommendStaffing("Development and fundraising services; grant strategy and Salesforce data infrastructure",{amount:67500,basis:"published"});
  expect(hacia.roles.length).toBe(3);
 });
 it("keeps compressed project timeline distinct from an RFP submission deadline",()=>{
  const scope="Develop training curriculum. Conduct program evaluation and market analysis.";
  const regular=recommendStaffing(scope,{amount:40000,basis:"published"});
  const compressed=recommendStaffing(scope+" Deliver within three weeks.",{amount:40000,basis:"published"});
  expect(compressed.roles.length).toBeGreaterThanOrEqual(regular.roles.length);
 });
 it("does not extrapolate an annual ceiling or invent a USD value from an unverified basis",()=>{
  expect(reviewStaffing(opportunity("Evaluation and engagement",40000,"ceiling USD per year with optional renewals"),[]).budget).toEqual({amount:40000,basis:"qualified"});
  expect(reviewStaffing(opportunity("Evaluation and engagement",50000,"unknown; reported estimate"),[]).budget).toEqual({amount:null,basis:"unknown"});
 });
});

describe("HPH-CI-ENH-04 MarComms terminology",()=>{
 it.each(["MarComms strategy","MarCom planning","Mar-Comms strategy","strategic messaging","brand strategy","integrated marketing strategy","audience engagement strategy","content strategy","social media strategy","communications campaign"])("maps %s to the canonical marketing communications skill",(scope)=>{
  const plan=recommendStaffing(scope,{amount:50000,basis:"published"});
  expect(plan.roles.filter(r=>r.label===PRINCIPAL_LABEL)).toHaveLength(1);
  expect(plan.roles.some(r=>r.skill==="marketing communications")).toBe(true);
 });
 it.each(["Salesforce implementation","AI governance","Program evaluation","Website redesign"])("does not manufacture a MarComms role for %s",(scope)=>{
  expect(recommendStaffing(scope,{amount:50000,basis:"published"}).roles.some(r=>r.skill==="marketing communications")).toBe(false);
 });
});
