import { useState, useRef, useEffect } from "react";
import { projectTimeframe } from "@/lib/opportunity-decision-controls";
import { Button } from "@/components/ui/button";
import { budgetDisplay, displayReviewDeadline, reviewDisposition, reviewStaffing, scopeDetail } from "@/lib/opportunity-review";
import type { Opportunity, Registry } from "@/lib/registry-model";

// Both entry points use the identical opportunity-specific, read-only handoff.
// It carries only the recorded scope, snapshot and suggestions, never a save.
export function teamBuilderLink(o:Opportunity,data:Registry){
 const url=new URL("https://hph-command-hub.vercel.app/consultants/consultants.html");
 url.searchParams.set("opportunity",o.id);
 url.hash=new URLSearchParams({context:JSON.stringify({id:o.id,issuer:o.issuer.slice(0,200),scope:(scopeDetail(o).overview+" "+scopeDetail(o).components.join(" ")).slice(0,2000),version:3,snapshot:{budget:budgetDisplay(o,data.activity),deadline:displayReviewDeadline(o.deadline),timeframe:projectTimeframe(o,data),disposition:reviewDisposition(o),retrievedAt:data.retrievedAt},roles:reviewStaffing(o,data.activity).roles})}).toString();
 return url.href;
}
 
export function OpportunityTeamBuilder({opportunity:o,data,headingLevel=4}:{opportunity:Opportunity;data:Registry;headingLevel?:3|4}){
 const Heading=headingLevel===3?"h3":"h4";
 const href=teamBuilderLink(o,data);
 const plan=reviewStaffing(o,data.activity);
 return <div className="mt-3 space-y-2">
  <Heading className="font-semibold">{headingLevel===4?<a className="text-teal-300 underline" href={href}>Suggested roles and responsibilities</a>:"Suggested roles and responsibilities"}</Heading>
  <p className="text-sm">Darian as principal + {plan.roles.length-1} delivery {plan.roles.length===2?"role":"roles"}</p>
  {plan.eligibilityWarning?<p className="text-xs text-amber-200">Confirm eligibility: the notice may restrict staffing to an individual consultant.</p>:null}
  <ul className="list-disc space-y-1 pl-5 text-sm">{plan.roles.map(role=><li key={role.label}><strong>{role.label}</strong> · {role.duties}</li>)}</ul>
  <InlineTeam key={o.id} opportunityId={o.id} href={href}/>
 </div>;
}


type Candidate={id:string;name:string;match?:string;fit?:string};
type TeamRole={key:string;label:string;duties:string;person:string;assignedName:string;response:string;principal:boolean;ranked:Candidate[];choices:string[]};
type Team={opportunityId:string;workspaceId:string;revision:number|null;signature:string;commercialAvailable:boolean;roles:TeamRole[];directory:Candidate[]};
function InlineTeam({opportunityId,href}:{opportunityId:string;href:string}){
 const [team,setTeam]=useState<Team|null>(null);
 const [selection,setSelection]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(false);
 const abort=useRef<AbortController|null>(null);
 const inFlight=useRef(false);
 useEffect(()=>()=>abort.current?.abort(),[]);
 const changes=team?.roles.filter(r=>(selection[r.key]??r.person)!==r.person).map(r=>({key:r.key,person:selection[r.key]??r.person}))??[];
 async function request(action:"load"|"save"){
  if(busy||inFlight.current||action==="save"&&(!team||!changes.length))return;
  if(action==="load"&&changes.length&&!window.confirm("Discard unsaved team selections and reload?"))return;
  inFlight.current=true;
  const controller=new AbortController();abort.current=controller;setBusy(true);setError(false);setMessage(action==="load"?"Loading consultant recommendations…":"Saving assignments…");
  try{
   const result=await fetch("/api/registry/team",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",signal:controller.signal,body:JSON.stringify({id:opportunityId,action,...(action==="save"&&team?{revision:team.revision,signature:team.signature,assignments:changes}:{})})});
   const value=await result.json();
   if(!result.ok)throw Error(typeof value?.error==="string"?value.error:"Team Builder unavailable.");
   if(value?.opportunityId!==opportunityId||!Array.isArray(value.roles)||!Array.isArray(value.directory)||typeof value.signature!=="string")throw Error("Team identity could not be verified.");
   setTeam(value);setSelection({});setMessage(action==="save"?"Assignments saved · revision "+value.revision:"");
  }catch(e){if(!controller.signal.aborted){setError(true);setMessage(e instanceof Error?e.message:"Team Builder unavailable. Reload before retrying.");}}
  finally{inFlight.current=false;if(!controller.signal.aborted)setBusy(false);}
 }
 return <section className="mt-3 space-y-3" aria-label="Inline Team Builder">
  <div className="flex flex-wrap gap-2">
   <Button variant="outline" disabled={busy} onClick={()=>void request("load")}>{team?"Reload recommendations":"Load team recommendations"}</Button>
   <Button variant="outline" asChild><a href={href}>Open Team Builder</a></Button>
  </div>
  {message&&<p role={error?"alert":"status"} className="text-sm">{message}</p>}
  {team&&<div className="space-y-3 rounded-lg border border-slate-700 p-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">Consultant recommendations</h4><span className="text-xs text-slate-400">{team.revision===null?"Unsaved team": "Saved revision "+team.revision}</span></div>
   <p className="text-xs text-slate-400" aria-live="polite">{team.roles.filter(r=>Boolean(selection[r.key]??r.person)).length} of {team.roles.length} roles assigned{changes.length?" · "+changes.length+" unsaved "+(changes.length===1?"change":"changes"):""}</p>
  {!team.commercialAvailable&&<p className="text-xs text-amber-200">Compensation preference data unavailable; rankings use recorded skills.</p>}
   <div className="grid gap-3 xl:grid-cols-2">
   {team.roles.map(r=>{
    const chosen=selection[r.key]??r.person;
    const ranked=new Set(r.ranked.map(p=>p.id));
    const others=team.directory.filter(p=>r.choices.includes(p.id)&&!ranked.has(p.id));
    return <div key={r.key} className="rounded-lg border border-slate-700 p-3">
     <h5 className="font-medium">{r.label}</h5>
     <p className="mt-1 text-xs text-slate-400">{r.duties}</p>
     {r.ranked.length?<ol className="mt-2 space-y-1 text-sm">{r.ranked.map((p,i)=><li key={p.id}><span className="font-medium">{r.principal?"Principal":i===0?"Top recommendation":"Backup "+i}: {p.name}</span>{p.match&&<span className="text-xs text-slate-400"> · {p.match}</span>}</li>)}</ol>:<p className="mt-2 text-xs">No recorded skill match. Choose an active consultant if appropriate.</p>}
     <label className="mt-3 block text-sm">Assign {r.label}
      <select className="mt-1 block w-full rounded-lg border border-slate-700 bg-background p-2 text-foreground" value={chosen} disabled={busy||r.principal} onChange={e=>{setSelection(prev=>({...prev,[r.key]:e.target.value}));setMessage("");setError(false);}}>
       <option value="">Unassigned</option>
       {chosen&&!r.choices.includes(chosen)&&<option value={chosen}>{r.assignedName||"Existing assignment (unavailable)"}</option>}
       {r.ranked.length>0&&<optgroup label="Ranked matches">{r.ranked.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
       {others.length>0&&<optgroup label="Other active consultants">{others.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
      </select>
     </label>
    </div>;
   })}
   </div>
   <p className="text-xs text-slate-400">Recommendations are not availability confirmations. Changing an assigned consultant clears their prior compensation agreement; estimates and hours remain unchanged.</p>
   <Button disabled={!changes.length||busy} onClick={()=>void request("save")}>Save assignments</Button>
  </div>}
 </section>;
}
