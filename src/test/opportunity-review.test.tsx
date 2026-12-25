import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { budgetEvent, displayReviewDeadline, latestBudgetReport, parseBudgetEvent, reviewStaffing, validBudgetReport } from "@/lib/opportunity-review";
import { OpportunityReviewCard } from "@/components/opportunity-review-card";
import type { Opportunity, Registry } from "@/lib/registry-model";
afterEach(cleanup);
const opportunity:Opportunity={id:"RFP-X",issuer:"Example",scope:"AI data strategy",type:"RFP",deadline:"2027-01-01",budget:null,basis:"unknown",state:"Research",notes:"",url:"https://example.org/rfp",version:1};
const data:Registry={retrievedAt:"2026-12-22T00:00:00Z",opportunities:[opportunity],qualification:[],runs:[],sources:[],evidence:[],activity:[],writable:true,integrityIssues:[],writerMode:"intelligence"};
describe("opportunity review",()=>{
 it("converts known deadlines to Pacific Time",()=>{
  expect(displayReviewDeadline("2027-01-08 18:00 ET")).toBe("1/8/27 3:00 PM PT");
  expect(displayReviewDeadline("Rolling until filled")).toBe("Rolling until filled");
  expect(displayReviewDeadline("2027-02-31")).toBe("2027-02-31");
 });
 it("keeps reported budgets separate and validates provenance",()=>{
  const report={amount:80000,note:"Issuer call"};
  expect(parseBudgetEvent(budgetEvent(report))).toEqual(report);
  expect(validBudgetReport({amount:-1,note:"Call"})).toBe(false);
  expect(validBudgetReport({amount:1,note:""})).toBe(false);
  expect(latestBudgetReport([["header"],["RFP-X",1,budgetEvent(report),"BUDGET-1"]],"RFP-X")).toEqual({report,run:"BUDGET-1"});
  expect(parseBudgetEvent("APP:Pursue")).toBeNull();
 });
 it("suggests roles from scope and presents direct source and deferred automation",()=>{
  expect(reviewStaffing(opportunity,[]).roles[1]?.skill).toBe("artificial intelligence");
  const onBudget=vi.fn().mockResolvedValue(true);
  render(<OpportunityReviewCard opportunity={opportunity} data={data} onBudget={onBudget} onNote={vi.fn()} onDecision={vi.fn()} busy={false}/>);
  expect(screen.getByRole("link",{name:"Official procurement source"}).getAttribute("href")).toBe(opportunity.url);
  expect((screen.getByRole("button",{name:"Auto-Pursue"}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Edit budget"}));
  fireEvent.change(screen.getByLabelText("Reported budget (USD)"),{target:{value:"80000"}});
  fireEvent.change(screen.getByLabelText("Source or conversation note"),{target:{value:"Issuer call"}});
  fireEvent.click(screen.getByRole("button",{name:"Save budget"}));
  expect(onBudget).toHaveBeenCalledWith("RFP-X",{amount:80000,note:"Issuer call"});
 });
});



