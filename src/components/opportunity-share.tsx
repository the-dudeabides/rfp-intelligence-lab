import { useId, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Opportunity } from "@/lib/registry-model";

type Preview = { from:string; to:string; subject:string; text:string; approval:string };
type ShareResponse = Partial<Preview> & { ok?:boolean; error?:string; uncertain?:boolean };
async function shareRequest(payload:unknown) {
  const response=await fetch("/api/registry/share",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  return {response,body:await response.json() as ShareResponse};
}
export function OpportunityShare({opportunity,className}:{opportunity:Opportunity;className:string}) {
  const recipientHelpId=useId();
  const [open,setOpen]=useState(false);
  const [note,setNote]=useState("");
  const [recipient,setRecipient]=useState("");
  const [preview,setPreview]=useState<Preview|null>(null);
  const [previewNote,setPreviewNote]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [finished,setFinished]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const inFlight=useRef(false);
  const sent=useRef(false);
  const invalidated=note.trim()!==previewNote||recipient.trim().toLowerCase()!==preview?.to;

  async function generate(value:string, selectedRecipient?:string) {
    if(inFlight.current||sent.current)return;
    inFlight.current=true;setBusy(true);setPreview(null);setStatus("Preparing preview…");
    try {
      const {response,body}=await shareRequest({phase:"preview",id:opportunity.id,note:value,...(selectedRecipient===undefined?{}:{recipient:selectedRecipient})});
      if(!response.ok||!body.from||!body.to||!body.subject||!body.text||!body.approval) {
        setStatus(body.error||"Unable to prepare preview.");return;
      }
      setPreview({from:body.from,to:body.to,subject:body.subject,text:body.text,approval:body.approval});
      setRecipient(body.to);setPreviewNote(value.trim());setStatus("");
    } catch {setStatus("Unable to load preview. Nothing was sent.");}
    finally {inFlight.current=false;setBusy(false);}
  }
  function changeOpen(next:boolean) {
    if(inFlight.current)return;
    setOpen(next);
    if(next&&!uncertain) {
      sent.current=false;
      setNote("");setRecipient("");setPreview(null);setFinished(false);setUncertain(false);setStatus("");
      void generate("");
    }
  }
  async function send() {
    if(inFlight.current||sent.current||!preview||invalidated)return;
    inFlight.current=true;setBusy(true);setStatus("Sending approved email…");
    try {
      const {response,body}=await shareRequest({phase:"send",approval:preview.approval});
      if(response.ok&&body.ok===true) {
        sent.current=true;setFinished(true);setStatus("Opportunity shared with "+(body.to||preview.to)+".");return;
      }
      if(body.uncertain||response.status>=500&&response.status!==503) {
        sent.current=true;setUncertain(true);setStatus(body.error||"Delivery unconfirmed. Check the mailbox before sharing again.");return;
      }
      setStatus(body.error||"Unable to send. Refresh the preview before trying again.");
      setPreview(null);
    } catch {
      sent.current=true;setUncertain(true);setStatus("Delivery unconfirmed. Check the mailbox before sharing again.");
    } finally {inFlight.current=false;setBusy(false);}
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild><button type="button" className={className+" inline-flex items-center gap-1.5"} aria-label={"Share "+opportunity.issuer}><Share2 size={15} aria-hidden="true"/>Share</button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Share opportunity</DialogTitle><DialogDescription>Review the email before approving delivery. Sharing does not change the opportunity’s status.</DialogDescription></DialogHeader>
      <p className="font-medium">{opportunity.issuer}</p>
      {!finished&&!uncertain&&<>
        <div className="grid gap-1">
          <label className="grid gap-2 text-sm font-medium">Recipient email
            <input type="email" autoComplete="email" spellCheck={false}
              className="rounded-md border border-input bg-background p-3 text-sm font-normal text-foreground"
              value={recipient} maxLength={254} disabled={busy} required placeholder="Enter an email address"
              aria-describedby={recipientHelpId} onChange={event=>setRecipient(event.target.value)}/>
          </label>
          <p id={recipientHelpId} className="text-xs text-muted-foreground">Enter your own approved email to test, or the other approved HPH email.</p>
        </div>
        <label className="grid gap-2 text-sm font-medium">Personal note (optional)
          <textarea className="min-h-20 rounded-md border border-input bg-background p-3 text-sm font-normal text-foreground"
            value={note} maxLength={1500} disabled={busy} placeholder="Add why this opportunity is worth reviewing…" onChange={event=>setNote(event.target.value)}/>
        </label>
        {(invalidated||!preview)&&<button className="justify-self-start rounded-md border border-input px-3 py-2 text-sm" type="button" disabled={busy||!recipient.trim()} onClick={()=>void generate(note,recipient)}>Refresh preview</button>}
        {preview&&<section className="grid gap-2 rounded-lg border border-border bg-background p-4 text-sm" aria-label="Email preview">
          <p className="break-words"><strong>From:</strong> RFP Lab via {preview.from}</p>
          <p className="break-words"><strong>To:</strong> {preview.to}</p>
          <p className="break-words"><strong>Subject:</strong> {preview.subject}</p>
          <div className="whitespace-pre-wrap break-words border-t border-border pt-3">{preview.text}</div>
        </section>}
      </>}
      {status&&<p role={uncertain?"alert":"status"} className="break-words text-sm">{status}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="rounded-md border border-input px-4 py-2 text-sm" onClick={()=>changeOpen(false)} disabled={busy}>{finished||uncertain?"Close":"Cancel"}</button>
        {!finished&&!uncertain&&<button type="button" disabled={busy||!preview||invalidated}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50" onClick={()=>void send()}>Approve &amp; send</button>}
      </div>
    </DialogContent>
  </Dialog>;
}
