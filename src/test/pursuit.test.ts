import { describe,it,expect } from "vitest";
import {parseRegistry,lifecycle} from "@/lib/registry-model";
const fixture={retrievedAt:"2026-12-09T12:00:00Z",opportunities:[["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"],["RFP-X","Example","AI","RFP","2027-01-01",1000,"ceiling 1000","Research","","",1]],qualification:[],runs:[],sources:[]};
describe("append-only pursuit decisions",()=>{
 it("archives and restores without changing canonical source state",()=>{const header=["ID","Version","Event","Run"];const a=["RFP-X",1,"APP:Archive","APP-one"];const b=["RFP-X",1,"APP:Restore","APP-two"];const date=new Date(fixture.retrievedAt);const archived=parseRegistry({...fixture,activity:[header,a]}).opportunities[0]!;expect(archived.state).toBe("Research");expect(lifecycle(archived,date)).toBe("Archive");expect(lifecycle(parseRegistry({...fixture,activity:[header,a,b]}).opportunities[0]!,date)).toBe("Active");});
 it("defaults to read-only",()=>expect(parseRegistry(fixture).writable).toBe(false));
});
