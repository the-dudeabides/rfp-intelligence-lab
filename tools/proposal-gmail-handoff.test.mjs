import test from "node:test";
import assert from "node:assert/strict";
import {planOriginalThreadDraft,createOriginalThreadDraft,prepareOriginalSubmissionBinding} from "./proposal-gmail-handoff.mjs";
function fixture() {
  return {record:{opportunityId:"fixture-rfp",revision:3,ownerId:"fixture-owner",status:"submitted",submittedOn:"2026-12-01",expectedDecisionOn:null,lastFollowUpOn:null,resolvedOn:null,correspondenceRef:"fixture-ref",followUpDays:21},
  actor:{authorized:true,userId:"fixture-owner",mailbox:"owner@example.test"},
  binding:{opportunityId:"fixture-rfp",ref:"fixture-ref",ownerId:"fixture-owner",provider:"gmail",mailbox:"owner@example.test",verifiedIssuerSubmission:true,submittedOn:"2026-12-01",messageId:"m1",threadId:"t1",issuerEmail:"issuer@example.org",subject:"Proposal submission"},
  original:{id:"m1",threadId:"t1",mailbox:"owner@example.test",from:"owner@example.test",to:["issuer@example.org"],labels:["SENT"],subject:"Proposal submission",sentAt:"2026-12-01T14:00:00Z"},today:"2026-12-29",expectedRevision:3};
}
test("genuine due submission produces exact message, thread, recipient and subject",()=>{
  const p=planOriginalThreadDraft(fixture());
  assert.deepEqual([p.messageId,p.threadId,p.recipient,p.subject,p.key],["m1","t1","issuer@example.org","Re: Proposal submission",'["fixture-rfp","2026-12-22"]']);
});
for(const [name,change] of [
 ["draft",f=>f.record.status="draft"],["terminal",f=>f.record.status="won"],["missing owner",f=>f.record.ownerId=null],
 ["stale revision",f=>f.expectedRevision=2],["unauthorized",f=>f.actor.authorized=false],["wrong account",f=>f.actor.mailbox="other@example.test"],
 ["wrong owner",f=>f.actor.userId="different"],["unverified submission",f=>f.binding.verifiedIssuerSubmission=false],
 ["internal review",f=>{f.binding.issuerEmail="darian@helpingpeoplehelp.com";f.original.to=["darian@helpingpeoplehelp.com"];}],
 ["Darian personal review",f=>{f.binding.issuerEmail="darian@darianheyman.com";f.original.to=["darian@darianheyman.com"];}],
 ["no correspondence",f=>f.record.correspondenceRef=null],["wrong opportunity",f=>f.binding.opportunityId="other"],
 ["recipient mismatch",f=>f.original.to=["other@example.org"]],["thread mismatch",f=>f.original.threadId="wrong"],["message mismatch",f=>f.original.id="wrong"],
 ["wrong sender",f=>f.original.from="other@example.org"],["unsent original",f=>f.original.labels=["DRAFT"]],["subject mismatch",f=>f.original.subject="Other"],
 ["header injection",f=>{f.original.subject=f.binding.subject="Proposal\r\nBcc: other@example.org"}],
 ["not due",f=>f.record.expectedDecisionOn="2027-01-01"],["invalid date",f=>f.record.submittedOn="2026-11-31"],
 ["wrong send date",f=>f.original.sentAt="2026-12-02T12:00:00Z"],["already followed up",f=>f.record.lastFollowUpOn="2026-12-28"],
 ["bad interval",f=>f.record.followUpDays=0],["future submission",f=>f.today="2026-11-30"],
 ["future follow-up",f=>f.record.lastFollowUpOn="2026-12-30"]
]) test("blocks "+name,()=>{const f=fixture();change(f);assert.throws(()=>planOriginalThreadDraft(f));});
function harness({response,throwCreate=false,throwReceipt=false,reserved=true}={}) {
 const f=fixture(), calls=[];
 const repository={readAuthorized:async()=>f,reserveCurrent:async plan=>{calls.push(["reserve",plan.key]);return {disposition:reserved?"reserved":"existing",id:"r1"}},recordDraft:async (...args)=>{calls.push(["receipt",...args]);if(throwReceipt)throw Error("receipt unavailable")},markUncertain:async id=>{calls.push(["uncertain",id])}};
 const connector={readMessage:async id=>{calls.push(["read",id]);return f.original},createDraft:async args=>{calls.push(["draft",args]);if(throwCreate)throw Error("timeout");return response??{id:"draft1",message:{thread_id:"t1",label_ids:["DRAFT"]}}}};
 return {calls,run:()=>createOriginalThreadDraft({request:{expectedRevision:3},repository,connector,today:f.today})};
}
test("connector call is strictly a draft in exact message, no CC/BCC or send",async()=>{const h=harness();assert.deepEqual(await h.run(),{state:"draft-created",draftId:"draft1"});const args=h.calls.find(c=>c[0]==="draft")[1];assert.equal(args.reply_message_id,"m1");assert.equal(args.to,"issuer@example.org");assert.equal(args.subject,"Re: Proposal submission");assert.equal(args.cc,undefined);assert.equal(args.bcc,undefined);assert.deepEqual(h.calls.map(c=>c[0]),["read","reserve","draft","receipt"]);});
test("duplicate/stale reservation no external draft",async()=>{const h=harness({reserved:false});assert.equal((await h.run()).state,"blocked");assert.deepEqual(h.calls.map(c=>c[0]),["read","reserve"]);});
for(const [name,opts] of [["timeout",{throwCreate:true}],["wrong thread",{response:{id:"draft1",message:{thread_id:"other",label_ids:["DRAFT"]}}}],["sent label",{response:{id:"draft1",message:{thread_id:"t1",label_ids:["DRAFT","SENT"]}}}],["missing receipt",{response:{}}],["failed receipt write",{throwReceipt:true}]])test("fail closed on "+name,async()=>{const h=harness(opts);assert.equal((await h.run()).state,"reconcile-required");assert.equal(h.calls.filter(c=>c[0]==="draft").length,1);assert.equal(h.calls.at(-1)[0],"uncertain");});

test("ineligible or foreign proposal never reads from Gmail",async()=>{
 for(const update of [f=>f.record.expectedDecisionOn="2027-01-15",f=>f.actor.authorized=false,f=>f.binding.ownerId="other"]){
  const f=fixture();update(f);let reads=0;
  await assert.rejects(createOriginalThreadDraft({request:{expectedRevision:3},repository:{readAuthorized:async()=>f},connector:{readMessage:async()=>{reads++;return f.original;}},today:f.today}));
  assert.equal(reads,0);
 }
});

function bindingFixture(){const f=fixture();f.record.correspondenceRef=null;return {...f,issuerEmail:f.binding.issuerEmail,evidenceVerified:true};}
test("binds only independently verified original sent issuer proposal",()=>{const p=prepareOriginalSubmissionBinding(bindingFixture());assert.equal(p.messageId,"m1");assert.equal(p.threadId,"t1");assert.equal(p.issuerEmail,"issuer@example.org");assert.equal(p.verifiedIssuerSubmission,true);});
for(const [label,change] of [["unverified",f=>f.evidenceVerified=false],["existing binding",f=>f.record.correspondenceRef="prior"],["draft",f=>f.record.status="draft"],["wrong issuer",f=>f.issuerEmail="other@example.org"],["internal review",f=>{f.issuerEmail="darian@helpingpeoplehelp.com";f.original.to=[f.issuerEmail]}],["wrong owner",f=>f.actor.userId="other"],["unsent original",f=>f.original.labels=["DRAFT"]],["stale",f=>f.expectedRevision=2]]) test("binding rejects "+label,()=>{const f=bindingFixture();change(f);assert.throws(()=>prepareOriginalSubmissionBinding(f));});
