import {useState} from "react";
import {proposalGmailHandoff} from "@/lib/proposal-gmail-handoff-request";
import type {ProposalRecord} from "@/lib/proposal-lifecycle";

export function ProposalGmailHandoff({record,account,today,canWrite}:{record:ProposalRecord;account:string;today:string;canWrite:boolean}){
 const [feedback,setFeedback]=useState("");
 if(record.status!=="submitted")return null;
 const handoff=proposalGmailHandoff(record,account,today,canWrite);
 return <section className="space-y-2 rounded-lg border p-3" aria-label="Gmail follow-up handoff">
  <h3 className="font-semibold">Original-thread follow-up</h3>
  <p className="text-sm">The connected Gmail operator verifies the original issuer submission, then prepares an unsent reply draft when eligible. No new Gmail permissions or sending from the Lab.</p>
  {!handoff?<p role="status" className="text-sm">{!canWrite?"Read-only access.":record.ownerId!==account?"The assigned proposal owner must request the handoff.":"No follow-up is due."}</p>:<>
   <p className="text-sm">Copy this request into your connected Gmail assistant. It must verify the current record and durable reservation before making any draft. Copying does not create a draft.</p>
   <label className="block text-sm" htmlFor="proposal-gmail-handoff-request">Handoff request</label>
   <textarea id="proposal-gmail-handoff-request" readOnly rows={5} value={handoff.request} className="w-full rounded border bg-background p-2 text-xs"/>
   <button type="button" className="rounded border px-3 py-2" onClick={async()=>{try{await navigator.clipboard.writeText(handoff.request);setFeedback("Request copied. No draft has been created.");}catch{setFeedback("Copy unavailable. Select and copy the request manually.");}}}>Copy {handoff.action==="verify original submission"?"verification":"draft"} request</button>
   {feedback&&<p role="status" className="text-sm">{feedback}</p>}
  </>}
 </section>;
}
