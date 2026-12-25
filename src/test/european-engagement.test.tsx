import { describe, expect, it } from "vitest";
import { isEuropeanEngagement, displayEngagementScope } from "@/lib/european-engagement";
import { render, screen } from "@testing-library/react";
import { EuropeanEngagementTag, EuropeanEngagementDetails } from "@/components/european-engagement-tag";
import type { Opportunity } from "@/lib/registry-model";

const opportunity=(changes:Partial<Opportunity>={}):Opportunity=>({
 id:"RFP-FIXTURE",issuer:"Synthetic issuer",scope:"Research scope",notes:"",type:"RFP",deadline:"Unknown",budget:null,basis:"unknown",state:"Research",url:"https://example.com",version:1,...changes,
});
describe("European engagement display",()=>{
 it("shows the exact legacy marker once and removes it from display only",()=>{
  const o=opportunity({scope:"Research scope; delivery plan [EUROPE DELIVERY/PRESENCE CHECK]",notes:"EUROPE DELIVERY/PRESENCE CHECK: Verify local fieldwork."});
  expect(isEuropeanEngagement(o)).toBe(true);
  expect(isEuropeanEngagement(o)).toBe(true);
  expect(displayEngagementScope(o.scope)).toBe("Research scope; delivery plan");
  expect(o.scope).toContain("[EUROPE DELIVERY/PRESENCE CHECK]");
  render(<><EuropeanEngagementTag opportunity={o}/><EuropeanEngagementDetails opportunity={o}/></>);
  expect(screen.getByText("European Engagement",{exact:true})).toBeInTheDocument();
  expect(screen.getByText(/Verify local fieldwork/)).toBeInTheDocument();
 });
 it("handles existing explicit notes, UK shorthand and future canonical annotation",()=>{
  for(const o of [
   opportunity({notes:"Verify deadlines. Europe-based procurement: on-site requirements unverified."}),
   opportunity({scope:"Research scope [EUROPE DELIVERY: UK presence check]"}),
   opportunity({notes:"Geography flag: European engagement\nVerify registration."}),
  ]) expect(isEuropeanEngagement(o)).toBe(true);
  expect(displayEngagementScope("Research scope [EUROPE DELIVERY: UK presence check]")).toBe("Research scope");
 });
 it("preserves unrelated brackets, negative geographic mentions and non-European records",()=>{
  const o=opportunity({scope:"Global research [draft] including European comparisons",notes:"Kazakhstan; not assumed Europe.",basis:"EUR fee"});
  expect(isEuropeanEngagement(o)).toBe(false);
  expect(displayEngagementScope(o.scope)).toBe(o.scope);
  render(<><EuropeanEngagementTag opportunity={o}/><EuropeanEngagementDetails opportunity={o}/></>);
  expect(screen.queryByText("European Engagement",{exact:true})).not.toBeInTheDocument();
 });
 it("covers individually audited historical IDs and leaves requirements explicit",()=>{
  for(const id of ["RFP-NIMD-PROGRAMME-MEL-2027","RFP-EIT-UM-AI-MOBILITY-COMPETITIVENESS-STUDY","RFP-COE-12281-MULTILEVEL-GOVERNANCE"])expect(isEuropeanEngagement(opportunity({id}))).toBe(true);
 });
});
