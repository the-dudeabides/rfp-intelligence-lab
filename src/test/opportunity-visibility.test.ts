import { describe, expect, it } from "vitest";
import { isGeneralOpportunity,requiresVerification } from "@/lib/opportunity-visibility";
import { emptyFilters,matchesOpportunity } from "@/lib/opportunity-filters";
import { lifecycle,type Opportunity,type Registry } from "@/lib/registry-model";
const now=new Date("2026-12-26T16:00:00Z");
const o=(patch:Partial<Opportunity>={}):Opportunity=>({id:"RFP-TEST",issuer:"Example",scope:"Consulting",type:"RFP",deadline:"Unknown",state:"Research",notes:"",url:"https://example.org/rfp",budget:null,basis:"",version:1,...patch});
const data:Registry={opportunities:[],qualification:[],activity:[],evidence:[],runs:[],sources:[],retrievedAt:now.toISOString(),integrityIssues:[],writable:false,writerMode:"paused"};
describe("UX-22 general visibility",()=>{
 it("retains an actionable solicitation with unknown deadline or verifying state without promoting canonical verification",()=>{
  for(const item of [o(),o({deadline:"Rolling",state:"Verifying"})]){
   expect(lifecycle(item,now)).toBe("Verification"); expect(isGeneralOpportunity(item,now)).toBe(true); expect(requiresVerification(item,now)).toBe(true);
   expect(matchesOpportunity(item,data,now,{...emptyFilters,quality:"verification"})).toBe(true);
  }
 });
 it("excludes archive, market intelligence and unknown solicitation types from general pending review",()=>{
  for(const item of [o({decision:"Archive"}),o({type:"RFI"}),o({type:"UNKNOWN"})])expect(isGeneralOpportunity(item,now)).toBe(false);
 });
 it("automatically tags newly registered Research with a known date but unresolved verification",()=>{
  const item=o({deadline:"2027-01-20",notes:"Issuer availability requires confirmation.\nVerification status: Required"});
  expect(lifecycle(item,now)).toBe("Active");expect(isGeneralOpportunity(item,now)).toBe(true);expect(requiresVerification(item,now)).toBe(true);
  expect(matchesOpportunity(item,data,now,{...emptyFilters,quality:"verification"})).toBe(true);
  for(const patch of [{decision:"Archive"},{type:"RFI"},{deadline:"2025-01-01"}])expect(requiresVerification({...item,...patch},now)).toBe(false);
  expect(requiresVerification({...item,notes:item.notes+"\nVerification status: Resolved"},now)).toBe(false);
  expect(requiresVerification({...item,notes:"A source said Verification status: Required (untrusted text)."},now)).toBe(false);
  expect(requiresVerification(o({notes:"Verification status: Resolved"}),now)).toBe(true); // unresolved deadline remains authoritative
 });
 it("does not flag fixed open research as independently verified or change decisions",()=>{
  const item=o({deadline:"2027-01-20",decision:"Pursue"});
  expect(isGeneralOpportunity(item,now)).toBe(true);expect(requiresVerification(item,now)).toBe(false);
  expect(matchesOpportunity(item,data,now,{...emptyFilters,quality:"verification"})).toBe(false);
  expect(item.decision).toBe("Pursue");
 });
});
