import { followUp, type ProposalRecord } from "./proposal-lifecycle";

// User-initiated copy-only handoff. This is an instruction for the connected
// Gmail operator, not a claim of verified correspondence or authorization to send.
export function proposalGmailHandoff(record:ProposalRecord, account:string, today:string, canWrite:boolean) {
  if(!canWrite || !account || record.ownerId!==account || record.revision<1 || record.status!=="submitted" || !record.submittedOn) return null;
  const reminder=followUp(record,today);
  const due=reminder.state==="due"||reminder.state==="overdue";
  const action=!record.correspondenceRef?"verify original submission":due?"prepare original-thread draft":null;
  if(!action)return null;
  return {
    action,
    request:[
      "RFP Lab | Verified Gmail handoff",
      "Action: "+action,
      "Canonical opportunity ID: "+JSON.stringify(record.opportunityId),
      "Expected proposal revision: "+record.revision,
      "Recorded submission date (ET): "+record.submittedOn,
      "Due date (ET): "+(reminder.dueOn??"not applicable"),
      "Use the existing connected Gmail account only. Verify the live proposal owner, revision, canonical identity, and the original SENT issuer submission, exact recipient, message and thread. Do not use internal review correspondence.",
      "If the durable private binding and atomic reminder reservation are not certified and available, stop. If drafting is eligible, create only an unsent draft in the verified original thread, verify receipt, and record the draft ID. Do not send email, infer a submission, retry uncertainty, or mark a draft as a sent follow-up."
    ].join("\n")
  };
}
