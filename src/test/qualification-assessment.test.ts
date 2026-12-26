import { describe,it,expect } from "vitest";
import { assessQualification,qualificationFitLabel,effectiveQualificationRank,serviceFit,scoreQualification } from "@/lib/qualification-assessment";
import type { Opportunity,Registry } from "@/lib/registry-model";
const now=new Date("2026-12-26T12:00:00Z");
const o:Opportunity={id:"RFP-FIXTURE-QUAL",issuer:"Synthetic issuer",scope:"AI strategy and implementation",type:"RFP",deadline:"2027-01-12 10:00 ET",budget:50000,basis:"fixed USD",state:"Research",notes:"",url:"https://example.com/rfp",version:1};
const qheader=["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"];
const data:Registry={opportunities:[o],qualification:[qheader],runs:[],sources:[],activity:[],evidence:[],retrievedAt:now.toISOString(),writable:false,writerMode:"read-only",integrityIssues:[]};
const withOpportunity=(patch:Partial<Opportunity>)=>({...data,opportunities:[{...o,...patch}]});
describe("automated qualification assessment",()=>{
 it("scores explicit P1/P2/adjacent alignment and directional response window without assuming capability or economics",()=>{
  const before=JSON.stringify(data);
  const a=assessQualification(data,o,now);
  expect(a.label).toBe("High Fit · Requires Verification");
  expect(a.computed).toEqual({lower:20,upper:100,coverage:20,gate:"UNKNOWN",tier:"RESEARCH"});
  expect(a.criteria.map(c=>c.rating)).toEqual([null,null,null,null,5,5]);
  expect(a.gates.map(g=>g.status)).toEqual(["UNKNOWN","PASS","UNKNOWN","UNKNOWN","UNKNOWN"]);
  expect(a.effectiveSource).toBe("automated");
  expect(effectiveQualificationRank(data,o.id,now)).toEqual(a.effective);
  expect(JSON.stringify(data)).toBe(before);
  expect(serviceFit({...o,scope:"Organizational capacity building"}).rating).toBe(4);
  expect(serviceFit({...o,scope:"Website redesign and marketing communications"}).rating).toBe(3);
  expect(serviceFit({...o,scope:"Evaluation of AI learning grants"}).rating).toBe(3);
  expect(serviceFit({...o,scope:"Consulting services",issuer:"AI strategy agency"}).rating).toBeNull();
 });
 it("does not turn unverified dates, budgets or short windows into eligibility or bid decisions",()=>{
  for(const deadline of ["Unknown","Rolling","2027-01-10 not issuer-verified"]){
   const d=withOpportunity({deadline});
   const a=assessQualification(d,d.opportunities[0]!,now);
   expect(a.computed?.coverage).toBe(10);
   expect(a.criteria[4]?.rating).toBeNull();
   expect(a.criteria[1]?.rating).toBeNull();
  }
  const d=withOpportunity({deadline:"2026-12-28"});
  const a=assessQualification(d,d.opportunities[0]!,now);
  expect(a.criteria[4]?.rating).toBe(2);
  expect(a.gates[4]?.status).toBe("UNKNOWN");
  expect(a.label).toBe("High Fit · Requires Verification");
 });
 it.each([{decision:"Decline"},{decision:"Archive"},{state:"Past deadline"},{type:"RFI"},{type:"UNKNOWN"},{deadline:"2026-12-25"}])("marks nonactionable records not applicable: %o",patch=>{
  const d=withOpportunity(patch);const a=assessQualification(d,d.opportunities[0]!,now);
  expect(a.applicable).toBe(false);expect(a.effective).toBeNull();expect(a.label).toBe("Not applicable");
 });
 it("keeps recorded formal and failed qualifications authoritative and preserves partial history",()=>{
  const partial={...data,qualification:[qheader,[o.id,"LAB-US-01 v0.2","UNKNOWN","10","100","10","RESEARCH","Strategic only"]]};
  const a=assessQualification(partial,o,now);
  expect(a.recorded?.lower).toBe(10);expect(a.effective?.coverage).toBe(20);expect(a.effectiveSource).toBe("automated");
  const formal={...data,qualification:[qheader,[o.id,"LAB-US-01 v0.2","PASS","75","90","85","STRONG","Verified"]]};
  expect(qualificationFitLabel(formal,o.id,now)).toBe("High Fit");expect(effectiveQualificationRank(formal,o.id,now)?.lower).toBe(75);
  const failed={...data,qualification:[qheader,[o.id,"LAB-US-01 v0.2","FAIL","0","100","0","NO-BID","Verified fail"]]};
  expect(qualificationFitLabel(failed,o.id,now)).toBe("Does Not Meet Criteria");
 });
 it("allows source-bound, explicitly verified issuer and HPH evidence to populate all rubric criteria",()=>{
  const issuer="Issuer confirms firm eligibility, scope, fee, response window and requirements.";
  const internal="ref: HPH-audit-001; verified synthetic bidder credentials, team capacity, costs, response readiness and competitive evidence.";
  const check="HPH qualification source check v1: "+JSON.stringify({source:o.url,checkedAt:now.toISOString(),issuerVerified:true,amendmentsChecked:true});
  const proof=(value:number|string)=>({value,issuerEvidence:issuer,hphEvidence:internal});
  const inputs="HPH qualification inputs v1: "+JSON.stringify({bidder:proof("PASS"),delivery:proof("PASS"),response:proof("PASS"),capability:proof(4),economics:proof(4),eligibility:proof(5),competition:proof(4),responseRating:proof(5)});
  const note=[check,"HPH verified internal evidence v1: "+internal,inputs].join("\n");
  const d:Registry={...data,qualification:[qheader,[o.id,"LAB-US-01 v0.2","UNKNOWN","0","100","0","RESEARCH",note]],evidence:[["ID","URL","Evidence origin","Verification status"],[o.id,o.url,"RFP-RUN-FIXTURE",issuer]],runs:[["Run ID","Date","Profile","Count","Notes"],["RFP-RUN-FIXTURE","2026-12-26","LAB-US-01 v0.2","1","Synthetic"]]};
  const a=assessQualification(d,o,now);
  expect(a.computed).toEqual({lower:87,upper:87,coverage:100,gate:"PASS",tier:"PRIORITY"});
  expect(a.label).toBe("High Fit");
  const mismatched={...d,evidence:[d.evidence[0]!,[o.id,"https://example.com/other","RFP-RUN-FIXTURE",issuer]]};
  expect(assessQualification(mismatched,o,now).computed?.coverage).toBe(20);
  const missingInternal={...d,qualification:[qheader,[o.id,"LAB-US-01 v0.2","UNKNOWN","0","100","0","RESEARCH",[check,inputs].join("\n")]]};
  expect(assessQualification(missingInternal,o,now).computed?.coverage).toBe(20);
  const changed={...d,opportunities:[{...o,version:2}]};
  expect(assessQualification(changed,changed.opportunities[0]!,now).computed?.coverage).toBe(20);
 });
 it("allows documented failure without changing canonical state and rejects malformed rubric inputs",()=>{
  const a=assessQualification(data,o,now);
  const gates=a.gates.map((g,i)=>i===2?{...g,status:"FAIL" as const}:g);
  expect(scoreQualification(gates,a.criteria).tier).toBe("NO-BID");
  expect(o.state).toBe("Research");
  expect(()=>scoreQualification(a.gates,a.criteria.map((c,i)=>i===0?{...c,rating:6}:c))).toThrow();
 });
});
