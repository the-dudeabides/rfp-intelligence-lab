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
   expect(p.roles.every(r=>r.duties.length<=300&&r.label.length<=150)).toBe(true);
  }
  expect(recommendStaffing("Professional services",unknown).roles.map(r=>r.label)).toEqual([PRINCIPAL_LABEL,"Delivery specialist (scope to confirm)"]);
  expect(recommendStaffing("Website redesign",unknown).roles[1]?.label).toMatch(/website/i);
 });
 it("treats budget as a soft influence: distinct complex scope can justify three even at a small budget",()=>{
  const plan=(scope:string,amount:number)=>recommendStaffing(scope,{amount,basis:"published"});
  const complex="AI assessment and readiness. Deliver a website redesign and accessible content.";
  expect(plan(complex,15000).roles.length).toBe(3);
  expect(plan("Website redesign and implementation roadmap",10000000).roles.length).toBe(2);
  const borderline="Website redesign. Conduct needs assessment and capacity assessment.";
  expect(plan(borderline,15000).roles.length).toBe(2);
  expect(plan(borderline,200000).roles.length).toBe(3);
  for(const amount of [9999,10000,10001,24999,25000,25001])expect(plan(complex,amount).roles.length).toBeGreaterThanOrEqual(2);
 });
 it("does not extrapolate an annual ceiling or invent a USD value from an unverified basis",()=>{
  expect(reviewStaffing(opportunity("Evaluation and engagement",40000,"ceiling USD per year with optional renewals"),[]).budget).toEqual({amount:40000,basis:"qualified"});
  expect(reviewStaffing(opportunity("Evaluation and engagement",50000,"unknown; reported estimate"),[]).budget).toEqual({amount:null,basis:"unknown"});
 });
});
