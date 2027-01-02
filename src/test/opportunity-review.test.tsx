import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { budgetEvent, displayReviewDeadline, latestBudgetReport, parseBudgetEvent, reviewStaffing, validBudgetReport } from "@/lib/opportunity-review";
import { OpportunityReviewCard } from "@/components/opportunity-review-card";
import { OpportunitySourceLink } from "@/components/opportunity-review-actions";
import type { Opportunity, Registry } from "@/lib/registry-model";
afterEach(cleanup);
const opportunity:Opportunity={id:"RFP-X",issuer:"Example",scope:"AI data strategy",type:"RFP",deadline:"2027-01-01",budget:null,basis:"unknown",state:"Research",notes:"",url:"https://example.org/rfp",version:1};
const data:Registry={retrievedAt:"2026-12-22T00:00:00Z",opportunities:[opportunity],qualification:[],runs:[],sources:[],evidence:[],activity:[],writable:true,integrityIssues:[],writerMode:"intelligence"};
describe("opportunity review",()=>{
 it("uses View RFP for direct PDFs, official portals and Shasta while preserving caveats and unavailable states",()=>{
  const {rerender}=render(<OpportunitySourceLink opportunity={opportunity} data={data}/>);
  expect(screen.getByRole("link",{name:"View RFP"})).toHaveAttribute("href",opportunity.url);
  expect(screen.getByText("Direct RFP document not verified")).toBeTruthy();
  const pdf={...opportunity,url:"https://example.org/rfp.pdf"};
  rerender(<OpportunitySourceLink opportunity={pdf} data={data}/>);
  expect(screen.getByRole("link",{name:"View RFP"})).toHaveAttribute("href",pdf.url);
  expect(screen.queryByText("Direct RFP document not verified")).toBeNull();
  rerender(<OpportunitySourceLink opportunity={{...opportunity,id:"RFP-SHASTA-27-12"}} data={data}/>);
  expect(screen.getByRole("link",{name:"View RFP"})).toHaveAttribute("href","https://procurement.opengov.com/portal/shastaca/projects/317025");
  expect(screen.getByText("Direct RFP document not verified")).toBeTruthy();
  expect(screen.getByText("Portal and annual ceiling require issuer verification")).toBeTruthy();
  rerender(<OpportunitySourceLink opportunity={{...opportunity,url:""}} data={data}/>);
  expect(screen.queryByRole("link",{name:"View RFP"})).toBeNull();
  expect(screen.getByText("RFP link unavailable")).toBeTruthy();
  rerender(<OpportunitySourceLink opportunity={{...opportunity,id:"RFP-LAWYERING-202611-STRATEGY"}} data={data}/>);
  expect(screen.queryByRole("link",{name:"View RFP"})).toBeNull();
  expect(screen.getByText("Solicitation unavailable · recorded deadline passed")).toBeTruthy();
 });
 it("keeps card actions top aligned, wraps on narrow screens and preserves verification without helper text",()=>{
  render(<OpportunityReviewCard opportunity={opportunity} data={{...data,shareEnabled:true}} onBudget={vi.fn()} onNote={vi.fn()} onDecision={vi.fn()} busy={false} now={new Date("2026-12-29T12:00:00Z")}/>);
  const link=screen.getByRole("link",{name:"View RFP"});
  expect(link).toHaveAttribute("href",opportunity.url);
  expect(link).toHaveAttribute("title","Direct RFP document not verified");
  expect(link).toHaveAttribute("aria-description","Direct RFP document not verified");
  expect(screen.queryByText("Direct RFP document not verified")).toBeNull();
  const actions=link.parentElement!.parentElement!;
  expect(actions).toHaveClass("flex-wrap","items-start","max-w-full");
  expect(actions).toContainElement(screen.getByRole("button",{name:"Pursue"}));
  expect(actions).toContainElement(screen.getByRole("button",{name:"Archive"}));
  expect(actions).toContainElement(screen.getByRole("button",{name:"Share Example"}));
  expect(screen.getByText("Deadline").parentElement).toHaveClass("flex-col","items-start","gap-2");
  expect(screen.getByText(/calendar days/)).toBeTruthy();
 });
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
  const activeOpportunity={...opportunity,deadline:new Date(Date.now()+30*86400000).toISOString().slice(0,10)};
  render(<OpportunityReviewCard opportunity={activeOpportunity} data={{...data,opportunities:[activeOpportunity]}} onBudget={onBudget} onNote={vi.fn()} onDecision={vi.fn()} busy={false}/>);
  expect(screen.getByRole("link",{name:"View RFP"}).getAttribute("href")).toBe(opportunity.url);
  expect(screen.queryByRole("button",{name:"Auto-Pursue"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Decline"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Edit budget"}));
  fireEvent.change(screen.getByLabelText("Reported budget (USD)"),{target:{value:"80000"}});
  fireEvent.change(screen.getByLabelText("Source or conversation note"),{target:{value:"Issuer call"}});
  fireEvent.click(screen.getByRole("button",{name:"Save budget"}));
  expect(onBudget).toHaveBeenCalledWith("RFP-X",{amount:80000,note:"Issuer call"});
 });
});



