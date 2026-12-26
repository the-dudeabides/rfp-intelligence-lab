import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpportunityTimeframeEditor } from "@/components/opportunity-timeframe-editor";
import { OpportunityReviewCard } from "@/components/opportunity-review-card";
import { noteEvent, visibleManualNote } from "@/lib/opportunity-review";
import { projectTimeframe, sourceTimeframeReport } from "@/lib/opportunity-decision-controls";
import { latestTimeframeReport, timeframeEvent, validTimeframeReport, type TimeframeReport } from "@/lib/timeframe-report";
import type { Opportunity, Registry } from "@/lib/registry-model";
afterEach(cleanup);
const opportunity:Opportunity={id:"RFP-TF",issuer:"Fixture",scope:"Strategy",type:"RFP",deadline:"Rolling until filled",budget:null,basis:"unknown",state:"Research",notes:"",url:"https://example.org/rfp",version:1};
const data:Registry={retrievedAt:"2026-12-25T00:00:00Z",opportunities:[opportunity],qualification:[],runs:[],sources:[],evidence:[],activity:[["ID","Version","Event","Run"]],writable:true,integrityIssues:[],writerMode:"intelligence"};
const report:TimeframeReport={status:"confirmed",period:"March–September 2027",evidence:"Issuer amendment",sourceUrl:"https://example.org/amendment"};
describe("UX-15 project timeframe",()=>{
 it("validates distinct statuses, flexible periods, evidence and safe links",()=>{
  expect(validTimeframeReport(report)).toBe(true);
  expect(validTimeframeReport({...report,evidence:"",sourceUrl:""})).toBe(false);
  expect(validTimeframeReport({...report,sourceUrl:"javascript:alert(1)"})).toBe(false);
  expect(validTimeframeReport({...report,status:"estimated",evidence:"",sourceUrl:"",period:"6 months"})).toBe(true);
  expect(validTimeframeReport({...report,status:"unknown",period:"6 months"})).toBe(false);
 });
 it("keeps the last exact-record manual report even if issuer data or notes change",()=>{
  const activity=[...data.activity,[opportunity.id,"1",timeframeEvent(report),"TIMEFRAME-1"],["RFP-OTHER","1",timeframeEvent({...report,period:"12 months"}),"TIMEFRAME-2"],[opportunity.id,"2","NOTE:"+JSON.stringify({text:"Period of performance: 8 months\nPeriod source: https://example.org/rfp"}),"NOTE-1"]];
  expect(latestTimeframeReport(activity,opportunity.id)?.report).toEqual(report);
  expect(projectTimeframe({...opportunity,version:2},{...data,activity})).toBe("March–September 2027 (confirmed by reviewer)");
  expect(projectTimeframe(opportunity,{...data,activity:[...activity,[opportunity.id,"2",timeframeEvent({status:"unknown",period:"",evidence:"No longer confirmed",sourceUrl:""}),"TIMEFRAME-3"]]})).toBe("Research required");
 });
 it("keeps legacy source-bound timeframe evidence out of user notes without dropping real or mixed notes",()=>{
  const evidence=noteEvent({text:"Period of performance: February–July 2027\nPeriod source: https://example.org/rfp\nSource: issuer-authored RFP, section 10."});
  const saved={...data,activity:[...data.activity,[opportunity.id,"1",evidence,"NOTE-evidence"]]};
  expect(projectTimeframe(opportunity,saved)).toBe("February–July 2027");
  expect(visibleManualNote(opportunity,saved)).toBeNull();
  render(<OpportunityReviewCard opportunity={opportunity} data={saved} busy={false} onBudget={vi.fn()} onNote={vi.fn()} onDecision={vi.fn()} onTimeframe={vi.fn()}/>);
  expect(screen.getByRole("button",{name:"Add Notes"})).toBeTruthy();
  expect(screen.queryByText(/Period source:/)).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Add Notes"}));
  expect((screen.getByLabelText("Opportunity notes") as HTMLTextAreaElement).value).toBe("");
  const ordinary=noteEvent({text:"Confirm workshops"});
  const both={...saved,activity:[...data.activity,[opportunity.id,"1",ordinary,"NOTE-ordinary"],[opportunity.id,"1",evidence,"NOTE-evidence"]]};
  expect(visibleManualNote(opportunity,both)?.note.text).toBe("Confirm workshops");
  const mixed=noteEvent({text:"Period of performance: February–July 2027\nPeriod source: https://example.org/rfp\nConfirm local workshops."});
  expect(visibleManualNote(opportunity,{...saved,activity:[...saved.activity,[opportunity.id,"1",mixed,"NOTE-mixed"]]})?.note.text).toContain("Confirm local workshops.");
 });
 it("opens a timeframe editor next to the budget control and submits only the timeframe",async()=>{
  const onTimeframe=vi.fn().mockResolvedValue(true);
  const onBudget=vi.fn();
  render(<OpportunityReviewCard opportunity={opportunity} data={data} onDecision={vi.fn()} onBudget={onBudget} onNote={vi.fn()} onTimeframe={onTimeframe} busy={false}/>);
  expect(screen.getByRole("button",{name:"Edit budget"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Edit timeframe"}));
  fireEvent.change(screen.getByLabelText("Timeframe status"),{target:{value:"confirmed"}});
  fireEvent.change(screen.getByLabelText("Project timeframe"),{target:{value:report.period}});
  fireEvent.change(screen.getByLabelText("Evidence or source note"),{target:{value:report.evidence}});
  fireEvent.change(screen.getByLabelText("Evidence URL (optional)"),{target:{value:report.sourceUrl}});
  fireEvent.click(screen.getByRole("button",{name:"Save timeframe"}));
  await waitFor(()=>expect(onTimeframe).toHaveBeenCalledWith(opportunity.id,report,null));
  expect(onBudget).not.toHaveBeenCalled();
  expect(await screen.findByText("Project timeframe saved.")).toBeTruthy();
 });
 it("renders saved timeframe in read-only pursuit context and hides editing",()=>{
  render(<OpportunityTimeframeEditor opportunity={{...opportunity,decision:"Pursue"}} data={{...data,writable:false,activity:[...data.activity,[opportunity.id,"1",timeframeEvent(report),"TIMEFRAME-1"]]}} busy={false} onTimeframe={vi.fn()} showValue/>);
  expect(screen.getByText("Project timeframe: March–September 2027 (confirmed by reviewer)")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Edit timeframe"})).toBeNull();
 });
});

describe("INT-01 source-bound timeframe classification",()=>{
 const published:TimeframeReport={status:"published",period:"6 months from award",evidence:"Issuer RFP, performance period.",sourceUrl:opportunity.url};
 const marker=(r:TimeframeReport)=>"Timeframe evidence: "+JSON.stringify(r);
 it("shows published durations and dates without inferring from the deadline",()=>{
  const o={...opportunity,notes:marker(published)};
  expect(projectTimeframe(o,data)).toBe("6 months from award");
  expect(sourceTimeframeReport(o,data)).toEqual(published);
  expect(projectTimeframe({...opportunity,notes:"Five-year strategic plan; bids due March 2027"},data)).toBe("Research required");
 });
 it("distinguishes reviewed no-period RFPs from unavailable sources and estimated periods",()=>{
  const unspecified:TimeframeReport={...published,status:"not_specified",period:"",evidence:"Full solicitation and available addenda reviewed; no performance period specified."};
  expect(projectTimeframe({...opportunity,notes:marker(unspecified)},data)).toBe("Not specified in RFP");
  expect(validTimeframeReport({...unspecified,evidence:""})).toBe(false);
  expect(validTimeframeReport({...unspecified,sourceUrl:""})).toBe(false);
  expect(projectTimeframe({...opportunity,notes:marker({...published,status:"unknown",period:""})},data)).toBe("Research required");
  expect(projectTimeframe({...opportunity,notes:marker({...published,status:"estimated"})},data)).toBe("6 months from award (estimated)");
 });
 it("rejects mismatched and malformed source evidence and preserves reviewer overrides",()=>{
  expect(projectTimeframe({...opportunity,notes:marker({...published,sourceUrl:"https://unrelated.example/rfp"})},data)).toBe("Research required");
  expect(projectTimeframe({...opportunity,notes:"Timeframe evidence: {broken"},data)).toBe("Research required");
  const o={...opportunity,notes:marker(published)};
  expect(projectTimeframe(o,{...data,activity:[...data.activity,[o.id,"1",timeframeEvent(report),"TIMEFRAME-manual"]]})).toContain("confirmed by reviewer");
 });
 it("recovers existing inline legacy records with source binding",()=>{
  expect(projectTimeframe({...opportunity,notes:"Check eligibility. Period of performance: 15 months\nPeriod source: "+opportunity.url},data)).toBe("15 months");
 });
 it("opens source-derived classification with its evidence, not a duplicated status suffix",()=>{
  const o={...opportunity,notes:marker(published)};
  render(<OpportunityTimeframeEditor opportunity={o} data={data} busy={false} onTimeframe={vi.fn()} showValue/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit timeframe"}));
  expect((screen.getByLabelText("Timeframe status") as HTMLSelectElement).value).toBe("published");
  expect((screen.getByLabelText("Project timeframe") as HTMLInputElement).value).toBe(published.period);
  expect((screen.getByLabelText("Evidence URL (optional)") as HTMLInputElement).value).toBe(opportunity.url);
 });
});
