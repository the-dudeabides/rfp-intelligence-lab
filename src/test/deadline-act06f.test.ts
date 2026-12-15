import {expect,it} from "vitest";
import {deadlineInstant,deadlineParts} from "../lib/deadline";
import {daysLeft,deadlineKind,deadlinePassed,submissionGroups,type Opportunity} from "../lib/registry-model";
const now=new Date("2026-12-15T13:00:00Z");
const shasta="January 12, 2027, 2:00pm Pacific Time - Los Angeles";
it("groups written and ISO dates without altering source rows",()=>{
  const row={deadline:shasta,state:"Research",type:"RFP"} as Opportunity;
  const groups=submissionGroups([row,{...row,deadline:"2027-01-12 14:00 PT"}],now);
  expect(groups).toHaveLength(1);
  expect(groups[0]?.[0]).toBe("2027-01-12");
  expect(row.deadline).toBe(shasta);
  expect(daysLeft(shasta,now)).toBe(28);
  expect(deadlineKind(shasta)).toBe("Fixed");
});
it.each([
 ["January 11, 2027 by 5:00 p.m. PT","2027-01-12T01:00:00Z"],
 ["2026-12-14 23:59 CET","2026-12-14T22:59:00Z"],
 ["2027-01-12T22:00:00.000Z","2027-01-12T22:00:00Z"],
 [shasta,"2027-01-12T22:00:00Z"],
 ["2026-12-16 12:00 PM EST","2026-12-16T17:00:00Z"],
 ["July 2, 2027 at 12:00 am Pacific Time","2027-07-02T07:00:00Z"],
 ["December 18, 2026, at 5:00 p.m. Eastern","2026-12-18T22:00:00Z"],
 ["2026-12-15 17:00 MT","2026-12-16T00:00:00Z"]
] as const)("uses the exact cutoff %s",(raw,utc)=>{
  const t=Date.parse(utc);
  expect(deadlineInstant(raw)).toBe(t);
  expect(deadlinePassed(raw,new Date(t-1))).toBe(false);
  expect(deadlinePassed(raw,new Date(t))).toBe(true);
});
it.each(["Rolling; review begins 2027-01-25","Not issuer-verified","February 29, 2027","2027-02-30","2027-01-12x",""])("does not invent %s",raw=>{
  expect(daysLeft(raw,now)).toBeNull();
  expect(deadlinePassed(raw,now)).toBe(false);
});
it.each(["March 14, 2027 2:30 am PT","November 7, 2027 1:30 am PT","January 1, 2027","January 1, 2027 12:00","2027-01-01 24:00 EST"])("keeps ambiguous time for review %s",raw=>{
  expect(deadlineParts(raw)).not.toBeNull();
  expect(deadlineInstant(raw)).toBeNull();
});
it("validates leap years and Eastern calendar boundaries",()=>{
  expect(daysLeft("February 29, 2028",now)).toBe(441);
  expect(daysLeft(shasta,new Date("2026-12-16T04:59:59Z"))).toBe(28);
});
