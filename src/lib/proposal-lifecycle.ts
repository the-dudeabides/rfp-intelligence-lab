import { z } from "zod";

// Proposal lifecycle is deliberately independent of opportunity review state,
// decision/receipt versions, and issuer deadline. Never infer a submission.
export const proposalStatuses = ["draft", "submitted", "won", "lost", "withdrawn"] as const;
export type ProposalStatus = typeof proposalStatuses[number];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => {
  const t = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(t) && s >= "1000-01-01" && new Date(t).toISOString().slice(0, 10) === s;
}, "Use a real calendar date (YYYY-MM-DD)");
const nonempty = z.string().trim().min(1).max(256);
const nullableDay = day.nullable();
export const proposalRecordSchema = z.object({
  opportunityId: nonempty,
  revision: z.number().int().nonnegative(),
  status: z.enum(proposalStatuses),
  ownerId: nonempty.nullable(),
  submittedOn: nullableDay,
  expectedDecisionOn: nullableDay,
  resolvedOn: nullableDay,
  lastFollowUpOn: nullableDay,
  // Only the authenticated correspondence adapter may bind this opaque reference.
  // It is not a URL, email address, or permission to send.
  correspondenceRef: nonempty.nullable(),
  followUpDays: z.number().int().min(1).max(90),
}).strict().superRefine((r, ctx) => {
  const reject = (path: string, message: string) => ctx.addIssue({code:"custom",path:[path],message});
  if (r.status === "draft" && (r.submittedOn || r.resolvedOn || r.lastFollowUpOn)) reject("status","Draft cannot have an actual submission, outcome, or follow-up");
  if (["submitted","won","lost"].includes(r.status) && !r.submittedOn) reject("submittedOn","An actual submission date is required");
  if (["won","lost","withdrawn"].includes(r.status) !== Boolean(r.resolvedOn)) reject("resolvedOn","Terminal outcomes require a resolution date; open records cannot have one");
  if (r.expectedDecisionOn && r.submittedOn && r.expectedDecisionOn < r.submittedOn) reject("expectedDecisionOn","Expected decision cannot precede submission");
  if (r.resolvedOn && r.submittedOn && r.resolvedOn < r.submittedOn) reject("resolvedOn","Outcome cannot precede submission");
  if (r.lastFollowUpOn && (!r.submittedOn || r.lastFollowUpOn < r.submittedOn || (r.resolvedOn && r.lastFollowUpOn > r.resolvedOn))) reject("lastFollowUpOn","Follow-up must be after submission and not after resolution");
});
export type ProposalRecord = z.infer<typeof proposalRecordSchema>;
export function emptyProposal(opportunityId: string): ProposalRecord {
  return proposalRecordSchema.parse({opportunityId, revision:0, status:"draft", ownerId:null, submittedOn:null, expectedDecisionOn:null, resolvedOn:null, lastFollowUpOn:null, correspondenceRef:null, followUpDays:21});
}
export function easternDay(now: Date): string {
  const p = new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const v = (type:string) => p.find(x=>x.type===type)?.value ?? "";
  return day.parse(v("year")+"-"+v("month")+"-"+v("day"));
}
function plusDays(value:string, days:number) {
  return day.parse(new Date(Date.parse(day.parse(value)+"T00:00:00Z")+days*86400000).toISOString().slice(0,10));
}
export function validateProposal(record:unknown, today:string): ProposalRecord {
  const r=proposalRecordSchema.parse(record);
  day.parse(today);
  for (const field of ["submittedOn","resolvedOn","lastFollowUpOn"] as const) {
    const value = r[field];
    if(value && value>today) throw Error(field+" cannot be in the future");
  }
  return r;
}
const transitions:Record<ProposalStatus,readonly ProposalStatus[]> = {
  draft:["draft","submitted","withdrawn"], submitted:["submitted","won","lost","withdrawn"],
  won:["won"],lost:["lost"],withdrawn:["withdrawn"],
};
// Pure validator. Durable optimistic concurrency, authorization and audit must
// be enforced transactionally by the proposal repository, not this function.
export function nextProposal(previous:ProposalRecord, proposed:unknown, expectedRevision:number, today:string):ProposalRecord {
  const curr=validateProposal(previous,today), next=validateProposal(proposed,today);
  if(curr.opportunityId!==next.opportunityId || curr.revision!==expectedRevision || next.revision!==curr.revision) throw Error("Stale or mismatched proposal");
  if(!transitions[curr.status].includes(next.status)) throw Error("Invalid proposal transition");
  if(curr.submittedOn && curr.submittedOn!==next.submittedOn) throw Error("Recorded submission cannot be rewritten through routine updates");
  if(curr.lastFollowUpOn && (!next.lastFollowUpOn || next.lastFollowUpOn<curr.lastFollowUpOn)) throw Error("Recorded follow-up cannot be rolled back");
  if(curr.resolvedOn && curr.resolvedOn!==next.resolvedOn) throw Error("Recorded outcome cannot be rewritten through routine updates");
  if(curr.resolvedOn && (curr.lastFollowUpOn!==next.lastFollowUpOn || curr.expectedDecisionOn!==next.expectedDecisionOn || curr.correspondenceRef!==next.correspondenceRef)) throw Error("Resolved proposal is closed to follow-up edits");
  return {...next,revision:curr.revision+1};
}
export type FollowUp = {state:"not-applicable"|"upcoming"|"due"|"overdue"; dueOn:string|null; basis:"issuer-date"|"elapsed"|"none"; key:string|null; draftBlocked:string|null};
export function followUp(record:ProposalRecord,today:string):FollowUp {
  const r=validateProposal(record,today);
  if(r.status!=="submitted" || !r.submittedOn) return {state:"not-applicable",dueOn:null,basis:"none",key:null,draftBlocked:null};
  const base=r.lastFollowUpOn ?? r.submittedOn;
  const useExpected=Boolean(r.expectedDecisionOn && (!r.lastFollowUpOn || r.expectedDecisionOn>r.lastFollowUpOn));
  const dueOn=useExpected?r.expectedDecisionOn!:plusDays(base,r.followUpDays);
  const state=dueOn<today?"overdue":dueOn===today?"due":"upcoming";
  const draftBlocked=!r.ownerId?"Assign an owner":!r.correspondenceRef?"Verify original correspondence":null;
  return {state,dueOn,basis:useExpected?"issuer-date":"elapsed",key:JSON.stringify([r.opportunityId,dueOn]),draftBlocked};
}
// Content only, no Gmail/API call. An authenticated provider must independently
// verify the thread belongs to the exact opportunity before creating a draft;
// reserve the follow-up key transactionally to prevent duplicate drafts.
export function draftFollowUp(record:ProposalRecord,today:string,verifiedCorrespondenceRef:string) {
  const due=followUp(record,today);
  if(!["due","overdue"].includes(due.state)||due.draftBlocked||!due.key||!record.correspondenceRef||record.correspondenceRef!==verifiedCorrespondenceRef) throw Error("Follow-up draft is not eligible");
  return {key:due.key,correspondenceRef:record.correspondenceRef,body:"Hello,\n\nI wanted to follow up on our proposal and check whether there is an update on the selection timeline. Please let us know if you need any additional information or have any questions.\n\nThank you,\nHelping People Help"};
}
export function proposalSummary(records:readonly ProposalRecord[],today:string) {
  const counts={draft:0,submitted:0,won:0,lost:0,withdrawn:0,due:0,overdue:0,needsOwner:0,needsCorrespondence:0};
  const ids=new Set<string>();
  for(const record of records) {
    const r=validateProposal(record,today);
    if(ids.has(r.opportunityId)) throw Error("Duplicate proposal opportunity ID");
    ids.add(r.opportunityId);
    counts[r.status]++;
    const f=followUp(r,today);
    if(f.state==="due") counts.due++;
    if(f.state==="overdue") counts.overdue++;
    if(r.status==="submitted"){if(!r.ownerId)counts.needsOwner++;if(!r.correspondenceRef)counts.needsCorrespondence++;}
  }
  return counts;
}

/** Never confuse an unavailable repository with an untracked opportunity. */
export function proposalDisplay(records:readonly ProposalRecord[]|null,opportunityId:string,today:string) {
 if(records===null)return {label:"Proposal status unavailable",submittedOn:null,followUpOn:null,followUpState:null};
 const record=records.find(r=>r.opportunityId===opportunityId);
 if(!record)return {label:"Not yet tracked",submittedOn:null,followUpOn:null,followUpState:null};
 const labels:Record<ProposalStatus,string>={draft:"In development",submitted:"Submitted / awaiting decision",won:"Won",lost:"Lost",withdrawn:"Withdrawn"};
 const reminder=followUp(record,today);
 return {label:labels[record.status],submittedOn:record.submittedOn,followUpOn:reminder.dueOn,followUpState:reminder.state};
}
/** Use the same strict read contract wherever the shared proposal list appears. */
export function readProposalList(body:unknown,today:string){
 if(!body||typeof body!=="object"||!("records" in body)||!Array.isArray(body.records)||!("canWrite" in body)||typeof body.canWrite!=="boolean")throw Error("Invalid proposal response");
 const records=body.records.map((r:unknown)=>validateProposal(r,today));
 if(records.some(r=>r.revision<1))throw Error("Invalid proposal revision");
 proposalSummary(records,today);
 return {records,canWrite:body.canWrite};
}
