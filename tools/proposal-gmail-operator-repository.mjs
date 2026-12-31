// Private operator bridge. rpc is an injected, service-authorized transport;
// never expose this module or service access through frontend/browser code.
const okId=x=>typeof x==="string"&&x.length>0&&x.length<=256&&!/[\x00-\x1f\x7f]/.test(x);
const reject=()=>{throw Error("Unverified proposal handoff repository receipt");};
export function makeOperatorRepository({rpc,principal}){
 if(typeof rpc!=="function"||!principal||principal.authorized!==true||!okId(principal.userId)||!okId(principal.actor)||!okId(principal.mailbox))reject();
 const identity={p_actor:principal.actor,p_owner_id:principal.userId,p_mailbox:principal.mailbox};
 const requestId=x=>{if(!okId(x))reject();return x;};
 async function call(name,params){const r=await rpc(name,{...identity,...params});if(!r||typeof r!=="object"||Array.isArray(r))reject();return r;}
 return Object.freeze({
  async bindVerified(plan){
   if(!plan||plan.verifiedIssuerSubmission!==true||plan.provider!=="gmail"||plan.ownerId!==principal.userId||plan.mailbox!==principal.mailbox||!okId(plan.opportunityId)||!Number.isSafeInteger(plan.revision)||plan.revision<1||!okId(plan.messageId)||!okId(plan.threadId)||!okId(plan.issuerEmail)||typeof plan.subject!=="string"||plan.subject.length<1||plan.subject.length>500||/[\x00-\x1f\x7f]/.test(plan.subject)||!okId(plan.sentAt)||!okId(plan.submittedOn))reject();
   const r=await call("rfp_gmail_handoff_bind",{p_opportunity_id:plan.opportunityId,p_expected_revision:plan.revision,p_message_id:plan.messageId,p_thread_id:plan.threadId,p_issuer_email:plan.issuerEmail,p_subject:plan.subject,p_sent_at:plan.sentAt,p_submitted_on:plan.submittedOn,p_verified_issuer_submission:true});
   if(!r.record||!okId(r.ref)||r.record.correspondenceRef!==r.ref||r.record.opportunityId!==plan.opportunityId||r.record.ownerId!==principal.userId||r.record.submittedOn!==plan.submittedOn||r.record.status!=="submitted"||r.record.revision!==plan.revision+1)reject();
   return {record:r.record,ref:r.ref};
  },
  async readAuthorized(request){
   if(!request||!okId(request.opportunityId)||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1)reject();
   const r=await call("rfp_gmail_handoff_read",{p_opportunity_id:request.opportunityId,p_expected_revision:request.expectedRevision});
   if(!r.record||!r.binding||r.record.opportunityId!==request.opportunityId||r.record.revision!==request.expectedRevision||r.record.ownerId!==principal.userId||r.binding.ownerId!==principal.userId||r.binding.mailbox!==principal.mailbox||r.binding.opportunityId!==request.opportunityId||r.binding.ref!==r.record.correspondenceRef)reject();
   return {record:r.record,binding:r.binding,actor:{authorized:true,userId:principal.userId,mailbox:principal.mailbox}};
  },
  async reserveCurrent(plan){
   if(!plan||plan.ownerId!==principal.userId||plan.mailbox!==principal.mailbox||!okId(plan.opportunityId)||!okId(plan.ref)||!okId(plan.threadId)||!okId(plan.messageId)||!Number.isSafeInteger(plan.revision)||plan.revision<1)reject();
   const r=await call("rfp_gmail_handoff_reserve",{p_opportunity_id:plan.opportunityId,p_expected_revision:plan.revision,p_correspondence_ref:plan.ref,p_reminder_key:plan.key,p_thread_id:plan.threadId,p_message_id:plan.messageId});
   if(r.disposition==="existing"||r.disposition==="stale")return {disposition:r.disposition};
   if(r.disposition!=="reserved"||!okId(r.id)||r.key!==plan.key||r.threadId!==plan.threadId||r.opportunityId!==plan.opportunityId)reject();
   return {disposition:"reserved",id:r.id};
  },
  async recordDraft(reservationId,receipt){
   if(!receipt||!okId(receipt.draftId)||!okId(receipt.threadId))reject();
   const r=await call("rfp_gmail_handoff_receipt",{p_reservation_id:requestId(reservationId),p_draft_id:receipt.draftId,p_thread_id:receipt.threadId});
   if(r.state!=="created"||r.id!==reservationId||r.draftId!==receipt.draftId||r.threadId!==receipt.threadId)reject();
  },
  async markUncertain(reservationId){
   const r=await call("rfp_gmail_handoff_uncertain",{p_reservation_id:requestId(reservationId)});
   // A receipt could have been committed before transport failed. That is also
   // quarantined against retries by the durable reservation.
   if(!["uncertain","created"].includes(r.state)||r.id!==reservationId)reject();
  }
 });
}
