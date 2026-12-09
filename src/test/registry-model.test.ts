import { describe,it,expect } from "vitest";
import { parseRegistry, metrics, daysLeft, safeUrl, lifecycle, deadlinePassed } from "@/lib/registry-model";
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const fixture={retrievedAt:"2026-12-09T12:00:00Z",opportunities:[header,["a","Example","AI","RFP","2026-12-16 17:00 ET",75000,"ceiling 75000","Research","","https://example.com",1],["b","Example 2","AI","RFP","Unknown",5000,"unknown","Research","","",1],["c","Example 3","AI","RFP","2026-11-01",25000,"ceiling 25000","Past deadline","","",1]],qualification:[],runs:[],sources:[]};
describe("registry model",()=>{
 it("preserves unknowns and excludes unsupported and historical budgets",()=>{const r=parseRegistry(fixture);expect(metrics(r,new Date(fixture.retrievedAt))).toEqual({total:3,research:1,ceiling:75000,due:1});});
 it("rejects duplicate IDs",()=>expect(()=>parseRegistry({...fixture,opportunities:[...fixture.opportunities,fixture.opportunities[1]]})).toThrow());
 it("rejects schema changes",()=>expect(()=>parseRegistry({...fixture,opportunities:[["Wrong"]]})).toThrow());
 it("uses calendar dates and preserves unknowns",()=>{expect(daysLeft("2026-12-16 17:00 ET",new Date(fixture.retrievedAt))).toBe(7);expect(daysLeft("2026-02-30",new Date(fixture.retrievedAt))).toBeNull();expect(daysLeft("Unknown",new Date(fixture.retrievedAt))).toBeNull();});
 it("rejects unsafe source URLs",()=>expect(safeUrl("javascript:alert(1)")).toBeNull());
});

describe("lifecycle",()=>{it("expires exact known times and preserves unknown dates",()=>{expect(deadlinePassed("2026-12-09 10:00 ET",new Date("2026-12-09T15:01:00Z"))).toBe(true);expect(deadlinePassed("2026-12-09 10:00 PT",new Date("2026-12-09T15:01:00Z"))).toBe(false);expect(deadlinePassed("Unknown",new Date())).toBe(false);});it("separates archive and verification",()=>{const r=parseRegistry(fixture);expect(r.opportunities.map(o=>lifecycle(o,new Date(fixture.retrievedAt)))).toEqual(["Active","Verification","Archive"]);});});
