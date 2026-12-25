import {describe,it,expect} from "vitest";
import {projectTimeframe,decisionEmailHtml,decisionEmailText,decisionOrder} from "../lib/opportunity-decision-controls";
import type {Opportunity,Registry} from "../lib/registry-model";
const record:Opportunity={id:"RFP-123",issuer:"Fixture",scope:"Submit a two-year plan",type:"RFP",deadline:"2027-01-19",budget:76000,basis:"unknown",state:"Research",notes:"",url:"https://example.com/rfp",version:1};
const data:Registry={retrievedAt:"2026-12-24T00:00:00Z",opportunities:[record],qualification:[],runs:[],sources:[],evidence:[],activity:[],writable:false,integrityIssues:[],writerMode:"paused"};
describe("SHARE-04 decision controls and timeframe",()=>{
 it("does not infer a performance period from a deadline or scope",()=>expect(projectTimeframe(record,data)).toBe("Research required"));
 it("requires deliberate source-associated period evidence",()=>{
  expect(projectTimeframe({...record,notes:"Period of performance: March–December 2027\nPeriod source: https://example.com/rfp"},data)).toBe("March–December 2027");
  expect(projectTimeframe({...record,notes:"Period of performance: March–December 2027\nPeriod source: https://unrelated.example/rfp"},data)).toBe("Research required");
 });
 it("reads append-only source-backed period notes without guessing",()=>{
  const note="Period of performance: 9 months\nPeriod source: https://example.com/rfp";
  expect(projectTimeframe(record,{...data,activity:[["ID","Version","Event","Run"],[record.id,"1","NOTE:"+JSON.stringify({text:note}),"NOTE-fixture"]]})).toBe("9 months");
 });
 it("renders transcript order with no automatic action or legacy shortlist button",()=>{
  expect(decisionOrder).toEqual(["Pursue","Auto-Pursue","Decline","Archive"]);
  const html=decisionEmailHtml("https://example.com",record.id);
  expect(html.indexOf("emailAction=pursue")).toBeLessThan(html.indexOf("Auto-Pursue (not available)"));
  expect(html.indexOf("Auto-Pursue (not available)")).toBeLessThan(html.indexOf("emailAction=decline"));
  expect(html.indexOf("emailAction=decline")).toBeLessThan(html.indexOf("emailAction=archive"));
  expect(html).not.toContain("emailAction=auto");expect(html).not.toContain("emailAction=shortlist");
  expect(decisionEmailText("https://example.com",record.id)).toContain("Auto-Pursue: not available");
 });
});
