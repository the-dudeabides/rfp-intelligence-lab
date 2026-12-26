import {describe,it,expect} from "vitest";
import {parseRegistry,type Opportunity} from "@/lib/registry-model";
import {scopeEnrichments,enrichOpportunityScope} from "@/lib/scope-enrichment-catalog";
import {scopeDetail,scopeDetailNotice,scopeSynopsis,reviewStaffing,budgetDisplay,budgetEvent,staffingBudget,workingBudgetSortValue} from "@/lib/opportunity-review";
import {structuredScope,boundScopeDetail} from "@/lib/scope-presentation";
import {opportunityEmailDetails} from "@/lib/hph-email";
const row=["RFP-AORN-FOUNDATION-BRAND-DIGITAL-STRATEGY-2027","AORN Foundation","Brand, marketing, communications and digital engagement strategy","RFP","January 20, 2027 at 5:00 p.m. MT",125000,"range USD 75000–125000 anticipated total project budget","Research","","https://nonprofit-jobs.org/RFP-Work-Hub/opportunities/aorn-foundation-brand-marketing-digital-engagement-strategy/aorn-foundation-brand-marketing-digital-engagement-strategy-rfp.pdf",1];
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const snapshot={opportunities:[header,row],qualification:[],runs:[],sources:[],retrievedAt:"2026-12-26T00:00:00Z"};
describe("HPH-RFP-DAR-01D scope presentation",()=>{
 it("uses the exact source-revision overlay in registry and email without changing the canonical row or staffing policy",()=>{
  const original=JSON.stringify(snapshot);
  const overlays=scopeEnrichments(snapshot.opportunities);
  expect(overlays).toHaveLength(1);
  const data=parseRegistry({...snapshot,scopeEnrichments:overlays});
  const o=data.opportunities[0]!;
  const detail=scopeDetail(o);
  expect(detail.overview).toContain("Foundation");
  expect(detail.components).toHaveLength(5);
  expect(detail.level).toBe("reviewed");
  expect(o.scope).toBe(row[2]);
  const raw=parseRegistry(snapshot).opportunities[0]!;
  expect(reviewStaffing(o,[])).toEqual(reviewStaffing(raw,[]));
  expect(scopeDetail(enrichOpportunityScope(raw))).toEqual(detail);
  const email=opportunityEmailDetails(data,raw);
  expect(email.text).toContain(detail.overview);
  for(const c of detail.components)expect(email.text).toContain(c);
  expect(JSON.stringify(snapshot)).toBe(original);
 });
 it("does not apply stale or mismatched enrichment",()=>{
  const overlays=scopeEnrichments(snapshot.opportunities);
  for(const [col,change] of [[0,"RFP-OTHER"],[2,"Changed scope"],[9,"https://example.com/other"],[10,999]] as const){
   const changed=[...row];changed[col]=change;
   const s={...snapshot,opportunities:[header,changed]};
   expect(scopeEnrichments(s.opportunities)).toHaveLength(0);
   expect(parseRegistry({...s,scopeEnrichments:overlays}).opportunities[0]?.scopeEnrichment).toBeUndefined();
  }
  expect(parseRegistry({...snapshot,scopeEnrichments:[...overlays,...overlays]}).opportunities[0]?.scopeEnrichment).toBeUndefined();
 });
 it("renders future structured scope and limited notices without invented details",()=>{
  const raw="Scope detail level: reviewed\nScope overview:\nIssuer seeks a plan. Research supports it. Staff provide input. The consultant produces recommendations.\nCore scope components:\n- Research\n- Staff engagement\n- Recommendations";
  const detail=structuredScope(raw)!;
  expect(detail.components).toEqual(["Research","Staff engagement","Recommendations"]);
  expect(scopeSynopsis(raw)).toBe("Issuer seeks a plan. Research supports it.");
  expect(scopeDetailNotice(detail)).toBe("");
  expect(structuredScope(raw.replace("- Research","Research"))).toBeUndefined();
  const limited=structuredScope("Scope detail level: limited\nScope overview:\nConsulting services.")!;
  expect(limited.components).toEqual([]);
  expect(scopeDetailNotice(limited)).toContain("Source detail limited");
  expect(scopeDetail({id:"RFP-UNKNOWN",issuer:"Unknown",scope:"Consulting services",type:"RFQ",state:"Research",version:1,url:"",deadline:"",notes:"",budget:null,basis:"unknown"} as Opportunity).overview).toBe("Consulting services");
 });
});

describe("HPH-RFP-INT-02 source-native budget evidence",()=>{
 const row=["RFP-EIT-UM-STRATEGIC-AGENDA-2028-2034","EIT Urban Mobility","Strategic agenda 2028–2034, operating model, sustainability and implementation roadmap","RFP","2027-01-13 16:00 CET","","not published; no verified total contract budget","Research","","https://www.eiturbanmobility.eu/request-for-proposal/strategic-consulting-services/",1];
 const fixture={...snapshot,opportunities:[header,row]};
 it("preserves canonical financial facts, produces qualified display, and keeps override precedence",()=>{
  const overlays=scopeEnrichments(fixture.opportunities);
  const o=parseRegistry({...fixture,scopeEnrichments:overlays}).opportunities[0]!;
  expect(o.budget).toBeNull();
  expect(budgetDisplay(o,[])).toBe("€365K max (€350K fees + €15K travel; excl. VAT)");
  expect(scopeDetail(o).document).toContain("Strategic-Consulting-Services-ext.pdf");
  expect(staffingBudget(o,[])).toEqual({amount:null,basis:"unknown"});
  expect(workingBudgetSortValue(o,[])).toBe(-1);
  expect(budgetDisplay(o,[["ID","Version","Event","Run"],[o.id,1,budgetEvent({amount:100000,note:"Manual report"}),"BUDGET-test"]])).toBe("$100K (reported)");
  expect(budgetDisplay({...o,budget:200000,basis:"fixed USD 200000"},[])).toBe("$200K (published)");
  expect(budgetDisplay(parseRegistry(fixture).opportunities[0]!,[])).toBe("Unknown");
  expect(boundScopeDetail({...o,version:o.version+1},overlays[0])).toBeUndefined();
 });
 it("rejects an unsafe budget source",()=>{
  const overlay=scopeEnrichments(fixture.opportunities)[0]!;
  const o=parseRegistry(fixture).opportunities[0]!;
  expect(boundScopeDetail(o,{...overlay,detail:{...overlay.detail,budgetEvidence:{label:"test",source:"javascript:alert(1)"}}})).toBeUndefined();
 });
});
