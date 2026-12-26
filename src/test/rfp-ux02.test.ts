import {describe,it,expect} from "vitest";
import {budgetDisplay,publishedCeiling,reviewDeadlineDay,reviewDisposition,reviewStaffing,scopeDetail,budgetEvent} from "@/lib/opportunity-review";
import type {Opportunity} from "@/lib/registry-model";
const base:Opportunity={id:"RFP-ALPHA",issuer:"City of Alpharetta",scope:"AI assessment roadmap",type:"RFP",deadline:"2027-01-07 00:30 ET",budget:null,basis:"Unknown",state:"Research",notes:"",url:"https://example.org",version:1};
describe("UX-02 shared presentation",()=>{
 it("uses manual decisions ahead of stale recorded state",()=>{
  expect(reviewDisposition({...base,decision:"Pursue"})).toBe("Active opportunities");
  expect(reviewDisposition({...base,decision:"Restore",state:"Pursuing"})).toBe("Awaiting your decision");
  expect(reviewDisposition({...base,decision:"Decline"})).toBe("Other");
 });
 it("separates reported budgets from published ceilings",()=>{
  const activity=[["ID"],[base.id,1,budgetEvent({amount:125000,note:"Issuer call"}),"BUDGET-1"]];
  expect(budgetDisplay(base,activity)).toBe("$125K (reported)");
  expect(publishedCeiling(base)).toBe(0);
  expect(publishedCeiling({...base,budget:125000,basis:"ceiling 125000"})).toBe(125000);
  expect(budgetDisplay({...base,budget:125000},[])).toBe("$125K (basis unverified)");
 });
 it("groups known instants by Pacific day across rollover and DST",()=>{
  expect(reviewDeadlineDay(base.deadline)).toBe("2027-01-06");
  expect(reviewDeadlineDay("2027-07-07 10:00 MT")).toBe("2027-07-07");
  expect(reviewDeadlineDay("2027-11-07 01:30 PT")).toBe("2027-11-07");
  expect(reviewDeadlineDay("Rolling until filled")).toBe("Rolling");
  expect(reviewDeadlineDay("Unknown")).toBe("Unknown");
 });
 it("includes source-supported scope and consistent role suggestions",()=>{
  const o={...base,id:"RFP-LAWYERING-202611-STRATEGY",issuer:"The Lawyering Project",scope:"Strategic planning"};
  expect(scopeDetail(o).components).toHaveLength(4);
  expect(scopeDetail(o).source).toContain("workable.com");
  expect(scopeDetail({...o,id:"RFP-UNRELATED-STRATEGY"}).source).toBeUndefined();
  expect(reviewStaffing(o,[]).roles.some(r=>/stakeholder|facilitat/i.test(r.duties))).toBe(true);
  expect(reviewStaffing(base,[]).roles[1]?.skill).toBe("artificial intelligence");
 });
});

