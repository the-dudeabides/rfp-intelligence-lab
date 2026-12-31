// Connector-mediated, operator-only Phase 2D boundary. No OAuth, network,
// credentials, mail send method, discovery runner or browser code.
const internal = new Set(["helpingpeoplehelp.com", "darianheyman.com"]);
const email = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const id = /^[a-zA-Z0-9_-]{1,256}$/;
const fail = () => { throw Error("Original-thread draft not eligible"); };
const requireValid = condition => { if (!condition) fail(); };
const address = value => typeof value === "string" && email.test(value) ? value.toLowerCase() : null;
const day = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const stamp = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0,10) === value;
};
const easternDay = value => {
  const p = new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(value));
  return ["year","month","day"].map(k=>p.find(x=>x.type===k)?.value).join("-");
};
// Only a trusted repository/operator bridge may supply the private binding.
// Binding must represent inspected recipient-side submission evidence, not an
// internal review, draft, portal-only bid, or guessed thread.
function preflight({record,binding,actor,today,expectedRevision}) {
  requireValid(record && binding && actor);
  const issuer=address(binding.issuerEmail), mailbox=address(actor.mailbox);
  requireValid(mailbox && issuer && mailbox!==issuer && !internal.has(issuer.split("@")[1]));
  requireValid(actor.authorized===true && actor.userId===record.ownerId && actor.userId===binding.ownerId);
  requireValid(binding.opportunityId===record.opportunityId && binding.ref===record.correspondenceRef && binding.ref);
  requireValid(binding.provider==="gmail" && binding.verifiedIssuerSubmission===true && binding.mailbox===mailbox);
  requireValid(record.status==="submitted" && record.revision===expectedRevision && Number.isSafeInteger(expectedRevision) && expectedRevision>0);
  requireValid(day(today) && day(record.submittedOn) && record.submittedOn<=today && record.submittedOn===binding.submittedOn);
  requireValid(!record.resolvedOn);
  requireValid(typeof binding.messageId==="string" && typeof binding.threadId==="string" && id.test(binding.messageId) && id.test(binding.threadId));
  const last=record.lastFollowUpOn, expected=record.expectedDecisionOn;
  requireValid(last==null || (day(last) && last>=record.submittedOn && last<=today));
  requireValid(expected==null || (day(expected) && expected>=record.submittedOn));
  requireValid(Number.isInteger(record.followUpDays) && record.followUpDays>=1 && record.followUpDays<=90);
  const dueOn=expected && (!last || expected>last) ? expected : new Date(Date.parse((last??record.submittedOn)+"T00:00:00Z")+record.followUpDays*86400000).toISOString().slice(0,10);
  requireValid(day(dueOn) && dueOn<=today);
  return {issuer,mailbox,dueOn};
}
export function planOriginalThreadDraft({record,binding,actor,original,today,expectedRevision}) {
  const {issuer,mailbox,dueOn}=preflight({record,binding,actor,today,expectedRevision});
  requireValid(original);
  requireValid(original.mailbox===mailbox && address(original.from)===mailbox && Array.isArray(original.labels) && original.labels.includes("SENT") && !original.labels.includes("DRAFT"));
  requireValid(original.id===binding.messageId && original.threadId===binding.threadId);
  requireValid(Array.isArray(original.to) && original.to.map(address).includes(issuer));
  requireValid(typeof original.subject==="string" && original.subject.length>0 && original.subject.length<=500 && !/[\r\n\x00-\x1f\x7f]/.test(original.subject) && original.subject===binding.subject);
  requireValid(easternDay(original.sentAt)===record.submittedOn);
  return Object.freeze({key:JSON.stringify([record.opportunityId,dueOn]),opportunityId:record.opportunityId,revision:expectedRevision,ref:binding.ref,ownerId:actor.userId,mailbox,threadId:binding.threadId,messageId:binding.messageId,recipient:issuer,subject:/^re:/i.test(original.subject)?original.subject:"Re: "+original.subject,body:"Hello,\n\nI wanted to follow up on our proposal and check whether there is an update on the selection timeline. Please let us know if you need any additional information or have any questions.\n\nThank you,\nHelping People Help"});
}
// The repository must implement durable atomic reservation against current
// revision, owner, binding and reminder key. An uncertain reservation remains
// locked until human reconciliation. The connector is restricted to original
// message read and createDraft. No automatic retry or follow-up status update.
export async function createOriginalThreadDraft({request,repository,connector,today}) {
  const snapshot=await repository.readAuthorized(request);
  preflight({...snapshot,today,expectedRevision:request.expectedRevision});
  const original=await connector.readMessage(snapshot.binding.messageId);
  const plan=planOriginalThreadDraft({...snapshot,original,today,expectedRevision:request.expectedRevision});
  const reservation=await repository.reserveCurrent(plan);
  if (!reservation || reservation.disposition!=="reserved") return {state:"blocked",reason:"existing or stale reservation"};
  try {
    const result=await connector.createDraft({reply_message_id:plan.messageId,to:plan.recipient,subject:plan.subject,payload:{mime_type:"text/plain",charset:"UTF-8",body:{content:plan.body}},response_fields:["id","message"]});
    if (!result?.id || result.message?.thread_id!==plan.threadId || !result.message?.label_ids?.includes("DRAFT") || result.message?.label_ids?.includes("SENT")) throw Error("Unverified draft receipt");
    await repository.recordDraft(reservation.id,{draftId:result.id,threadId:plan.threadId});
    return {state:"draft-created",draftId:result.id};
  } catch {
    // Even a timeout or failed receipt write may have created a draft.
    // The reservation must never be released or automatically retried.
    await repository.markUncertain(reservation.id);
    return {state:"reconcile-required"};
  }
}

// The operator must inspect the original issuer submission and confirm evidence
// independently; a browser text request or a search snippet is never evidence.
export function prepareOriginalSubmissionBinding({record,actor,original,issuerEmail,evidenceVerified,today,expectedRevision}){
 requireValid(record && actor && original && evidenceVerified===true);
 const mailbox=address(actor.mailbox),issuer=address(issuerEmail);
 requireValid(mailbox && issuer && mailbox!==issuer && !internal.has(issuer.split("@")[1]));
 requireValid(actor.authorized===true && typeof actor.userId==="string" && actor.userId.length>0 && actor.userId===record.ownerId);
 requireValid(record.status==="submitted" && !record.correspondenceRef && !record.resolvedOn && Number.isSafeInteger(expectedRevision) && expectedRevision>0 && record.revision===expectedRevision);
 requireValid(day(today) && day(record.submittedOn) && record.submittedOn<=today);
 requireValid(typeof original.id==="string" && id.test(original.id) && typeof original.threadId==="string" && id.test(original.threadId));
 requireValid(original.mailbox===mailbox && address(original.from)===mailbox && Array.isArray(original.labels) && original.labels.includes("SENT") && !original.labels.includes("DRAFT"));
 requireValid(Array.isArray(original.to) && original.to.map(address).includes(issuer));
 requireValid(typeof original.subject==="string" && original.subject.length>0 && original.subject.length<=500 && !/[\r\n\x00-\x1f\x7f]/.test(original.subject));
 requireValid(typeof original.sentAt==="string" && easternDay(original.sentAt)===record.submittedOn);
 return Object.freeze({opportunityId:record.opportunityId,revision:expectedRevision,ownerId:actor.userId,mailbox,provider:"gmail",messageId:original.id,threadId:original.threadId,issuerEmail:issuer,subject:original.subject,sentAt:original.sentAt,submittedOn:record.submittedOn,verifiedIssuerSubmission:true});
}
