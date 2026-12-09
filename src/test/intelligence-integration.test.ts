import {describe,it,expect} from "vitest";
import {parseRegistry,lifecycle,metrics,qualificationRank} from "@/lib/registry-model";
const header=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const qheader=["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"];
const now=new Date("2026-12-09T12:00:00Z");
const row=(id:string,type:string)=>[id,"Example","Consulting",type,"2027-01-12 14:00 EST","","unknown","Research","","",1];
const fixture={retrievedAt:now.toISOString(),opportunities:[header,row("RFP-FAMU-0005-2027","ITN"),row("RFI-X","RFI"),row("OTHER-X","UNKNOWN"),row("RFP-X","RFP")],qualification:[qheader,["RFP-FAMU-0005-2027","LAB-US-01 v0.2","UNKNOWN",8,98,10,"RESEARCH","Partial"],["RFP-X","LAB-US-01 v0.2","UNKNOWN",0,100,0,"RESEARCH","Unscored"]],runs:[],sources:[]};
describe("intelligence checkpoint integration",()=>{it("includes ITN, separates RFI and unknown types",()=>{const d=parseRegistry(fixture);expect(d.opportunities.map(o=>lifecycle(o,now))).toEqual(["Active","Market intelligence","Verification","Active"]);expect(metrics(d,now).research).toBe(2);});it("shows partial ranges without treating unknown as zero",()=>{const d=parseRegistry(fixture);expect(qualificationRank(d,"RFP-FAMU-0005-2027")).toEqual({lower:8,upper:98,coverage:10,gate:"UNKNOWN",tier:"RESEARCH"});expect(qualificationRank(d,"RFP-X")).toBeNull();});});
