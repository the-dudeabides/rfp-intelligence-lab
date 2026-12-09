import {describe,it,expect} from "vitest";
import {registryHeaders} from "@/lib/registry-integrity";
import {planInsert,type Snapshot,type InsertBundle} from "@/lib/ingestion-planner";
import {validateMilestones,controllingDeadlinePassed,type Milestone} from "@/lib/milestone-model";
const empty=():Snapshot=>({opportunities:[[...registryHeaders.opportunities]],qualification:[[...registryHeaders.qualification]],evidence:[[...registryHeaders.evidence]],activity:[[...registryHeaders.activity]],runs:[[...registryHeaders.runs]],sources:[[...registryHeaders.sources]]});
const id="RFP-EXAMPLE-01",run="RFP-RUN-EXAMPLE",profile="LAB-US-01 v0.2";
const bundle=():InsertBundle=>({opportunity:[id,"Example issuer","AI consulting","RFP","2027-01-08 18:00 ET","","unknown","Research","Concept note","https://example.com/notice",1],qualification:[id,profile,"UNKNOWN",10,100,10,"RESEARCH","Partial"],evidence:[id,"https://example.com/pdf",run,"Original, amendments unverified"],activity:[id,1,"New canonical discovery",run],run:[run,"2026-12-09",profile,1,"Supervised ingestion"]});
function committed(){const s=empty();const p=planInsert(s,bundle());for(const a of p.appends)s[a.target].push(a.row);return s;}
describe("pure insertion planner",()=>{
 it("plans exactly five appends without mutating input",()=>{const s=empty(),before=JSON.stringify(s);expect(planInsert(s,bundle()).appends).toHaveLength(5);expect(JSON.stringify(s)).toBe(before);});
 it("identical replay is no-op",()=>expect(planInsert(committed(),bundle())).toMatchObject({status:"IDENTICAL_NOOP",appends:[]}));
 it("conflicting replay is blocked",()=>{const b=bundle();b.opportunity[2]="Changed";expect(planInsert(committed(),b).status).toBe("BLOCKED");});
 it("partial commit blocked",()=>{const s=committed();s.evidence.pop();expect(planInsert(s,bundle()).status).toBe("BLOCKED");});
 it("blocks unsupported priority",()=>{const b=bundle();b.qualification[6]="PRIORITY";expect(planInsert(empty(),b).status).toBe("BLOCKED");});
 it("blocks manual disposition changes",()=>{const b=bundle();b.activity[2]="APP:Archive";expect(planInsert(empty(),b).status).toBe("BLOCKED");});
 it("blocks unverified numeric budget",()=>{const b=bundle();b.opportunity[5]=500;expect(planInsert(empty(),b).status).toBe("BLOCKED");});
 it("blocks duplicate issuer and scope under new ID",()=>{const b=bundle();for(const row of [b.opportunity,b.qualification,b.evidence,b.activity])row[0]="RFP-ALIAS";b.run[0]="RFP-RUN-ALIAS";b.evidence[2]=b.activity[3]=b.run[0]!;expect(planInsert(committed(),b).status).toBe("BLOCKED");});
});
const m:Milestone={opportunityId:id,milestoneId:"M1",type:"initial submission",raw:"2027-01-08 18:00 ET",timezone:"America/New_York",verifiedUtc:"2027-01-08T23:00:00Z",mandatory:true,controlling:true,evidenceUrl:"https://example.com/notice",verifiedAt:"2026-12-09T09:00:00Z",amendmentId:null,status:"recorded"};
describe("milestone contract",()=>{it("validates controlling deadline",()=>{expect(validateMilestones([m],new Set([id]))).toEqual([]);expect(controllingDeadlinePassed(m,new Date("2027-01-08T23:00:00Z"))).toBe(true);});it("questions and invited proposals cannot expire the original opportunity",()=>{for(const type of ["questions","invited proposal"] as const){const x={...m,type};expect(validateMilestones([x],new Set([id])).length).toBeGreaterThan(0);expect(controllingDeadlinePassed(x,new Date("2027-02-01"))).toBe(false);}});it("rejects duplicate controlling milestones",()=>expect(validateMilestones([m,{...m,milestoneId:"M2"}],new Set([id])).length).toBeGreaterThan(0));});

import {planRevision,planZeroRun,type RevisionBundle} from "@/lib/ingestion-planner";
function revision():RevisionBundle{const old=bundle().opportunity,n=old.slice();n[4]="2027-02-08 18:00 ET";n[10]=2;const run2="RFP-RUN-REVISION";return {expected:old,opportunity:n,evidence:[id,"https://example.com/amendment",run2,"Verified amendment"],activity:[id,2,"Verified deadline extension",run2],run:[run2,"2026-12-09",profile,0,"Amendment verification"],kind:"amendment",verifiedByResearch:true};}
describe("revision and zero-result planning",()=>{
 it("plans a versioned amendment without changing original snapshot or qualification",()=>{const s=committed(),before=JSON.stringify(s),p=planRevision(s,revision());expect(p.status).toBe("UPDATE");expect(p.replacement?.row[10]).toBe(2);expect(p.appends).toHaveLength(3);expect(JSON.stringify(s)).toBe(before);});
 it("rejects stale expected row",()=>{const b=revision();b.expected[8]="stale";expect(planRevision(committed(),b).status).toBe("BLOCKED");});
 it("requires upstream research verification",()=>expect(planRevision(committed(),{...revision(),verifiedByResearch:false}).status).toBe("BLOCKED"));
 it("preserves manual events in amendment plan",()=>{const s=committed();s.activity.push([id,1,"APP:Archive","APP-test"]);expect(planRevision(s,revision()).status).toBe("UPDATE");expect(s.activity.at(-1)?.[2]).toBe("APP:Archive");});
 it("replays committed revision without mutation",()=>{const s=committed(),p=planRevision(s,revision());s.opportunities[1]=p.replacement!.row;for(const a of p.appends)s[a.target].push(a.row);expect(planRevision(s,revision()).status).toBe("IDENTICAL_NOOP");});
 it("plans closure only with explicit verified closure",()=>{const b=revision();b.kind="closure";b.opportunity[7]="Closed";expect(planRevision(committed(),b).status).toBe("UPDATE");});
 it("records zero-result runs and rejects conflicting replay",()=>{const s=committed(),r=["RFP-RUN-ZERO","2026-12-09",profile,0,"No new verified notices"];expect(planZeroRun(s,r).appends).toHaveLength(1);s.runs.push(r);expect(planZeroRun(s,r).status).toBe("IDENTICAL_NOOP");expect(planZeroRun(s,[...r.slice(0,4),"Different"]).status).toBe("BLOCKED");});
 it("rejects normalized deadline mismatch",()=>{const x={...m,verifiedUtc:"2027-01-08T18:00:00Z"};expect(validateMilestones([x],new Set([id]))).toContain("Invalid normalized deadline");expect(controllingDeadlinePassed(x,new Date("2027-02-01"))).toBe(false);});
});
