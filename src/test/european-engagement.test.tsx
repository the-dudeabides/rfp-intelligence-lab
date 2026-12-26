import { describe, expect, it } from "vitest";
import { isInternationalEngagement, displayEngagementScope } from "@/lib/european-engagement";
import { render, screen } from "@testing-library/react";
import { InternationalEngagementTag, InternationalEngagementDetails } from "@/components/european-engagement-tag";
import type { Opportunity } from "@/lib/registry-model";

const opportunity=(changes:Partial<Opportunity>={}):Opportunity=>({
 id:"RFP-FIXTURE",issuer:"Synthetic issuer",scope:"Research scope",notes:"",type:"RFP",deadline:"Unknown",budget:null,basis:"unknown",state:"Research",url:"https://example.com",version:1,...changes,
});
describe("International engagement display",()=>{
 it("shows the exact legacy marker once and removes it from display only",()=>{
  const o=opportunity({scope:"Research scope; delivery plan [EUROPE DELIVERY/PRESENCE CHECK]",notes:"EUROPE DELIVERY/PRESENCE CHECK: Verify local fieldwork."});
  expect(isInternationalEngagement(o)).toBe(true);
  expect(isInternationalEngagement(o)).toBe(true);
  expect(displayEngagementScope(o.scope)).toBe("Research scope; delivery plan");
  expect(o.scope).toContain("[EUROPE DELIVERY/PRESENCE CHECK]");
  render(<><InternationalEngagementTag opportunity={o}/><InternationalEngagementDetails opportunity={o}/></>);
  expect(screen.getByText("International",{exact:true})).toBeInTheDocument();
  expect(screen.getByText(/Verify local fieldwork/)).toBeInTheDocument();
 });
 it("handles existing explicit notes, UK shorthand and future canonical annotation",()=>{
  for(const o of [
   opportunity({notes:"Verify deadlines. Europe-based procurement: on-site requirements unverified."}),
   opportunity({scope:"Research scope [EUROPE DELIVERY: UK presence check]"}),
   opportunity({notes:"Geography flag: European engagement\nVerify registration."}),
   opportunity({notes:"Geography flag: International engagement\nCanada; verify local delivery."}),
  ]) expect(isInternationalEngagement(o)).toBe(true);
  expect(displayEngagementScope("Research scope [EUROPE DELIVERY: UK presence check]")).toBe("Research scope");
 });
 it("preserves unrelated brackets, negative geographic mentions and unclassified records",()=>{
  const o=opportunity({scope:"Global research [draft] including European comparisons",notes:"Kazakhstan; not assumed Europe.",basis:"EUR fee"});
  expect(isInternationalEngagement(o)).toBe(false);
  expect(displayEngagementScope(o.scope)).toBe(o.scope);
  render(<><InternationalEngagementTag opportunity={o}/><InternationalEngagementDetails opportunity={o}/></>);
  expect(screen.queryByText("International",{exact:true})).not.toBeInTheDocument();
 });
 it("covers individually audited historical IDs and leaves requirements explicit",()=>{
  for(const id of ["RFP-NIMD-PROGRAMME-MEL-2027","RFP-EIT-UM-AI-MOBILITY-COMPETITIVENESS-STUDY","RFP-COE-12281-MULTILEVEL-GOVERNANCE"])expect(isInternationalEngagement(opportunity({id}))).toBe(true);
 });
 it("covers non-European and cross-border audited IDs, while preserving domestic and ambiguous records",()=>{
  for(const id of ["RFP-TEARFUND-BUSALICOM-BURUNDI-RESEARCH-2027","RFP-FAO-2026-58-AI-DIGITAL-MONITORING-KAZAKHSTAN","RFP-INNOVATION-SASKATCHEWAN-S-26-13-AI","RFP-VIETHOPE-READY-LMNA-2027","RFP-UNDP-ZWE-02296-DRMIS"])
    expect(isInternationalEngagement(opportunity({id}))).toBe(true);
  for(const id of ["RFP-GLOBAL-GROWERS-COMMUNICATIONS-2027","RFP-MERIDIAN-DATA-SALESFORCE-2027","RFP-CITY-OF-ARNOLD-MO-WEBSITE-2027"])
    expect(isInternationalEngagement(opportunity({id,issuer:"International Global Foundation",scope:"US website services",notes:"Domestic",basis:"GBP"}))).toBe(false);
 });
});
