import { useEffect, useRef, useState } from "react";
import { emptyProposal, nextProposal, validateProposal, readProposalList, type ProposalRecord } from "@/lib/proposal-lifecycle";
import { ProposalLifecycleDashboard } from "./proposal-lifecycle-dashboard";
import { ProposalLifecycleEditor } from "./proposal-lifecycle-editor";
import { ProposalDetailsEditor } from "./proposal-details-editor";
import {readProposalExtras,carryProposalDetails,validateProposalDetails,validateDetailsUpdate,type ProposalDetails,type ProposalExtra} from "@/lib/proposal-lifecycle-details";

type Identity={id:string;issuer:string};
export function ProposalLifecycleWorkspace({opportunities,eligibleIds,account,today,initialSelected=""}:{opportunities:readonly Identity[];eligibleIds:readonly string[];account:string;today:string;initialSelected?:string}){
 const [records,setRecords]=useState<ProposalRecord[]|null>(null);
 const [canWrite,setCanWrite]=useState(false);
 const [extras,setExtras]=useState<Map<string,ProposalExtra>|null>(null);
 const writeState=useRef<"ready"|"busy"|"uncertain">("ready");
 const [blocked,setBlocked]=useState(false);
 const [inFlight,setInFlight]=useState(false);
 const [selected,setSelected]=useState(initialSelected);
 const [includeHistory,setIncludeHistory]=useState(false);
 const [refresh,setRefresh]=useState(0);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const generation=useRef(0);
 const known=new Set(opportunities.map(o=>o.id));
 const selectable=new Set([...eligibleIds,...(records??[]).map(r=>r.opportunityId),...(includeHistory?opportunities.map(o=>o.id):[])]);
 const choices=opportunities.filter(o=>selectable.has(o.id)).sort((a,b)=>a.issuer.localeCompare(b.issuer));
 const headers={"X-RFP-Preference-Account":account};
 useEffect(()=>{
  const controller=new AbortController();const run=++generation.current;
  setLoading(true);setRecords(null);setCanWrite(false);setExtras(null);setError("");writeState.current="ready";setBlocked(false);setInFlight(false);
  void (async()=>{
   try{
    const response=await fetch("/api/registry/proposals",{headers:{"X-RFP-Preference-Account":account},credentials:"same-origin",cache:"no-store",signal:controller.signal});
    if(!response.ok)throw Error();
    const body=await response.json();
    const {records:checked,canWrite:writeAllowed}=readProposalList(body,today);
    const checkedExtras=readProposalExtras(body,checked,today);
    if(run===generation.current&&!controller.signal.aborted){setRecords(checked);setCanWrite(writeAllowed);setExtras(checkedExtras);}
   }catch{if(!controller.signal.aborted&&run===generation.current)setError("Proposal storage unavailable; no local fallback or inferred records.");}
   finally{if(!controller.signal.aborted&&run===generation.current)setLoading(false);}
  })();
  return ()=>{controller.abort();generation.current++;};
 },[account,today,refresh]);
 const current=records&&selected&&known.has(selected)&&selectable.has(selected)?records.find(r=>r.opportunityId===selected)??emptyProposal(selected):null;
 const currentExtra=current&&extras?extras.get(current.opportunityId):undefined;
 const persist=async(candidate:ProposalRecord,expectedRevision:number,details?:ProposalDetails)=>{
  if(!canWrite||!current||writeState.current!=="ready"||candidate.opportunityId!==current.opportunityId||candidate.revision!==expectedRevision)throw Error("Proposal edit not authorized");
  const expected=nextProposal(current,candidate,expectedRevision,today);
  const run=generation.current;
  const previousDetails=currentExtra?.details??null;
  if(details&&!extras)throw Error("Details unavailable");
  const expectedDetails=details?validateDetailsUpdate(current,previousDetails,expected,details,today):previousDetails?carryProposalDetails(previousDetails,expected):null;
  writeState.current="busy";setInFlight(true);
  try{
   const response=await fetch("/api/registry/proposals",{method:"POST",headers:{...headers,"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify(details?{record:candidate,details}:candidate)});
   if(!response.ok)throw Error("Save not confirmed");
   const body=await response.json();
   const saved=validateProposal(body.record,today);
   if(run!==generation.current||saved.opportunityId!==candidate.opportunityId||JSON.stringify(saved)!==JSON.stringify(expected))throw Error("Save receipt not verified");
   const checked=expectedDetails?validateProposalDetails(saved,body.details,today):null;
   if(JSON.stringify(checked)!==JSON.stringify(expectedDetails)||(!expectedDetails&&"details" in body))throw Error("Details receipt not verified");
   setRecords(previous=>previous?[...previous.filter(r=>r.opportunityId!==saved.opportunityId),saved]:null);
   setExtras(previous=>previous?new Map(previous).set(saved.opportunityId,{opportunityId:saved.opportunityId,details:checked,history:currentExtra?.history??[]}):null);
   writeState.current="ready";
   return {record:saved,details:checked};
  }catch(e){if(run===generation.current){writeState.current="uncertain";setBlocked(true);}throw e;}finally{if(run===generation.current)setInFlight(false);}
 };
 const save=async(candidate:ProposalRecord,expectedRevision:number)=>(await persist(candidate,expectedRevision)).record;
 const saveDetails=async(details:ProposalDetails,expectedRevision:number)=>{
  if(!current)throw Error("No selected proposal");
  const receipt=await persist(current,expectedRevision,details);
  if(!receipt.details)throw Error("Missing details receipt");
  return {record:receipt.record,details:receipt.details};
 };
 return <section className="mt-6 space-y-4 rounded-xl border p-4" aria-label="Shared proposal workspace">
  <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Proposals</h2><button type="button" className="rounded border px-3 py-2" disabled={loading||inFlight} onClick={()=>setRefresh(n=>n+1)}>Refresh proposals</button></div>
  {loading&&<p role="status">Loading shared proposals…</p>}
  {error&&<p role="alert">{error}</p>}
  {!loading&&<ProposalLifecycleDashboard records={records} opportunities={opportunities} today={today} account={account} onSelect={setSelected} extras={extras}/>}
  {records&&<div className="space-y-3"><label className="flex items-center gap-2"><input type="checkbox" checked={includeHistory} onChange={e=>{setIncludeHistory(e.target.checked);setSelected("");}}/>Include historical opportunities for reconciliation</label><label className="block">Select a proposal or opportunity<select aria-label="Select proposal" className="block w-full rounded border bg-background p-2" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select an opportunity</option>{choices.map(o=><option value={o.id} key={o.id}>{o.issuer} ({records.some(r=>r.opportunityId===o.id)?"tracked":"not yet tracked"})</option>)}</select></label>
   {!canWrite&&<p role="status">Read-only proposal access.</p>}
   {current&&canWrite&&<ProposalLifecycleEditor key={current.opportunityId+":"+current.revision+":"+refresh} record={current} today={today} account={account} save={save} externalDisabled={blocked||inFlight}/>}
   {current&&current.revision>0&&currentExtra&&<><ProposalDetailsEditor key={account+":"+current.opportunityId+":"+current.revision+":"+refresh} record={current} authoritativeDetails={currentExtra.details} today={today} canWrite={canWrite&&!blocked&&!inFlight} save={saveDetails}/><section aria-label="Verified correspondence history"><h3 className="font-semibold">Verified correspondence history</h3>{currentExtra.history.length?<ul>{currentExtra.history.map(event=><li key={event.receiptRef}>{event.occurredOn} · {event.kind.replaceAll("-"," ")}</li>)}</ul>:<p className="text-sm">No verified provider receipts recorded.</p>}</section></>}
   {current?.status==="submitted"&&<p className="text-sm">Original-thread follow-up drafting remains unavailable until a verified mailbox connection is authorized. No email is sent from this workspace.</p>}
  </div>}
 </section>;
}
