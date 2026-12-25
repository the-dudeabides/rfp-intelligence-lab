import {describe,it,expect} from "vitest";
import {budgetFacts,comparableCeiling} from "@/lib/budget-facts";
import {budgetDisplay,budgetEvent,publishedCeiling,scopeDetail,sourceBudgetDisplay,workingBudgetSortValue} from "@/lib/opportunity-review";
import type {Opportunity} from "@/lib/registry-model";
const o:Opportunity={id:"RFP-X",issuer:"Example",scope:"Scope",type:"RFP",deadline:"Unknown",budget:null,basis:"unknown",state:"Research",notes:"",url:"",version:1};
describe("published budget provenance",()=>{
 it("preserves ranges and excludes them from ceiling totals",()=>{
  const x={...o,budget:80000,basis:"range USD 60000-80000"};
  expect(budgetFacts(x)).toEqual({kind:"range",low:60000,high:80000});
  expect(budgetDisplay(x,[])).toBe("$60K–$80K (published range)");
  expect(publishedCeiling(x)).toBe(0);
 });
 it("does not promote secondary reports or qualified ceilings",()=>{
  expect(budgetFacts({...o,budget:125000,basis:"unknown; secondary reports 125000"}).kind).toBe("unknown");
  expect(comparableCeiling({...o,budget:40000,basis:"ceiling USD per year, optional renewal"})).toBeNull();
  expect(comparableCeiling({...o,budget:150000,basis:"ceiling USD including optional services"})).toBeNull();
  expect(comparableCeiling({...o,budget:40000,basis:"ceiling $40,000 maximum consulting budget"})).toBe(40000);
  expect(budgetFacts({...o,budget:90000,basis:"range USD 60000-80000"}).kind).toBe("unknown");
 });
 it("retains exact source links for reviewed scopes",()=>{
  expect(scopeDetail({...o,id:"RFP-CFO-2026-DIGITALADVOCACY"}).components).toHaveLength(4);
  expect(scopeDetail({...o,id:"RFP-ACCESSLIVING-AI-INDEPENDENCE-PILOT"}).source).toContain("accessliving.org");
 });
});


describe("working budget precedence",()=>{
 it("uses latest valid exact-ID report over a published figure without changing source metrics",()=>{
  const x={...o,budget:125000,basis:"ceiling 125000",version:3};
  const rows=[["ID","Version","Event","Run"],
   [x.id,1,budgetEvent({amount:150000,note:"First estimate"}),"BUDGET-1"],
   [x.id,1,"APP:Pursue","APP-1"],
   ["RFP-OTHER",1,budgetEvent({amount:200000,note:"Other record"}),"BUDGET-2"],
   [x.id,2,budgetEvent({amount:0,note:"Confirmed zero"}),"BUDGET-3"],
   [x.id,3,"Budget report:invalid","BUDGET-4"],
   [x.id,3,"APP:Restore","APP-2"]];
  expect(budgetDisplay(x,rows)).toBe("$0 (reported)");
  expect(workingBudgetSortValue(x,rows)).toBe(0);
  expect(sourceBudgetDisplay(x)).toBe("$125K (published)");
  expect(publishedCeiling(x)).toBe(125000);
  expect(budgetDisplay({...x,id:"RFP-NONE"},rows)).toBe("$125K (published)");
  expect(workingBudgetSortValue({...x,id:"RFP-NONE"},rows)).toBe(125000);
 });
});
