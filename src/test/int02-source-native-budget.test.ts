import { describe, expect, it } from "vitest";
import { budgetDisplay, budgetEvent, sourceBudgetDisplay, staffingBudget, workingBudgetSortValue } from "../lib/opportunity-review";
import { budgetFacts, comparableCeiling } from "../lib/budget-facts";
import type { Opportunity } from "../lib/registry-model";

const fixture = (basis: string, budget: number|null = null): Opportunity => ({
 id:"synthetic-budget",issuer:"Fixture",scope:"Test",type:"RFP",deadline:"2027-01-01",budget,basis,state:"Research",notes:"",url:"https://example.org/solicitation",version:1
});
describe("source-native budget presentation",()=>{
 it("retains qualified native currency and complete basis without interpreting it as USD",()=>{
  const o=fixture("not published in USD; EUR 750/day excluding VAT; no total published");
  expect(sourceBudgetDisplay(o)).toBe("Recorded source basis (not comparable USD): EUR 750/day excluding VAT; no total published");
  expect(budgetFacts(o)).toEqual({kind:"unknown"});
  expect(comparableCeiling(o)).toBeNull();
  expect(workingBudgetSortValue(o,[])).toBe(-1);
  expect(staffingBudget(o,[])).toEqual({amount:null,basis:"unknown"});
 });
 it("displays issuer-reported range with currency uncertainty intact",()=>{
  const o=fixture("unknown USD; issuer-posted listing indicates $2,000–$6,000 without verified currency, not converted or represented as USD");
  expect(sourceBudgetDisplay(o)).toBe("Recorded source basis (not comparable USD): issuer-posted listing indicates $2,000–$6,000 without verified currency, not converted or represented as USD");
  expect(budgetFacts(o)).toEqual({kind:"unknown"});
  expect(workingBudgetSortValue(o,[])).toBe(-1);
 });
 it("does not display arbitrary secondary guesses or infer an amount from missing evidence",()=>{
  expect(sourceBudgetDisplay(fixture("unknown USD; secondary estimate 5000"))).toBe("Unknown");
  expect(sourceBudgetDisplay(fixture("unknown USD; not disclosed"))).toBe("Unknown");
  expect(sourceBudgetDisplay(fixture("not published in USD; bidder priced"))).toBe("Unknown");
 });
 it("preserves catalog evidence priority and manual working-budget isolation",()=>{
  const o={...fixture("not published in USD; CAD 30000"),scopeEnrichment:{overview:"Synthetic",components:[],budgetEvidence:{label:"CAD 30,000 ceiling",source:"https://example.org/solicitation"}}};
  expect(sourceBudgetDisplay(o)).toBe("CAD 30,000 ceiling");
  const activity=[["ID","Version","Event","Run"],[o.id,"1",budgetEvent({amount:5000,note:"Manual working budget"}),"BUDGET-fixture"]];
  expect(budgetDisplay(o,activity)).toBe("$5K (reported)");
  expect(workingBudgetSortValue(o,activity)).toBe(5000);
  expect(staffingBudget(o,activity)).toEqual({amount:5000,basis:"reported"});
  expect(sourceBudgetDisplay(o)).toBe("CAD 30,000 ceiling");
 });
 it("preserves comparable USD published range and non-null unverified values",()=>{
  expect(sourceBudgetDisplay(fixture("range USD 5000–8000",8000))).toBe("$5K–$8K (published range)");
  expect(sourceBudgetDisplay(fixture("unknown",8000))).toBe("$8K (basis unverified)");
 });
});
