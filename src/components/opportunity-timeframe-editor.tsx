import { useState } from "react";
import { allowedDecisionActions, type Opportunity, type Registry } from "@/lib/registry-model";
import { projectTimeframe } from "@/lib/opportunity-decision-controls";
import { latestTimeframeReport, validTimeframeReport, type TimeframeReport } from "@/lib/timeframe-report";
export type SaveTimeframe=(id:string,report:TimeframeReport,expectedRun:string|null)=>Promise<boolean>;
export function OpportunityTimeframeEditor({opportunity:o,data,busy,onTimeframe,showValue=false,valueOnly=false}:{opportunity:Opportunity;data:Registry;busy:boolean;onTimeframe?:SaveTimeframe|undefined;showValue?:boolean;valueOnly?:boolean}){
 const saved=latestTimeframeReport(data.activity,o.id);
 const [editing,setEditing]=useState(false);
 const [report,setReport]=useState<TimeframeReport>({status:"estimated",period:"",evidence:"",sourceUrl:""});
 const [expectedRun,setExpectedRun]=useState<string|null>(null);
 const [message,setMessage]=useState("");
 const [saving,setSaving]=useState(false);
 const canWrite=Boolean(onTimeframe)&&data.writable&&!busy&&!saving&&data.integrityIssues.length===0&&allowedDecisionActions(o,new Date()).includes("Pursue");
 const input="block w-full rounded-lg border border-slate-700 px-3 py-2 text-sm bg-background";
 function edit(){
  const current=projectTimeframe(o,data);
  setReport(saved?.report??{status:"estimated",period:current==="Research required"?"":current,evidence:"",sourceUrl:""});
  setExpectedRun(saved?.run??null);setMessage("");setEditing(true);
 }
 async function save(){
  if(!canWrite||!onTimeframe)return;
  if(!validTimeframeReport(report)){setMessage("Enter a valid period; confirmed timeframes need a source or evidence note.");return;}
  setSaving(true);setMessage("");
  try{const ok=await onTimeframe(o.id,report,expectedRun);if(ok){setEditing(false);setMessage("Project timeframe saved.");}else setMessage("Timeframe not confirmed. Refresh before retrying.");}
  catch{setMessage("Timeframe not confirmed. Refresh before retrying.");}
  finally{setSaving(false);}
 }
 return <div className="min-w-0 space-y-1">
  {showValue&&<p className={valueOnly?"font-medium break-words":"text-xs"}>{valueOnly?"":"Project timeframe: "}{projectTimeframe(o,data)}</p>}
  {editing&&saved?.report.evidence&&<p className="text-xs text-slate-400 whitespace-pre-wrap">{saved.report.evidence}</p>}
  {editing&&saved?.report.sourceUrl&&<a className="text-xs underline" href={saved.report.sourceUrl} target="_blank" rel="noopener noreferrer">Timeframe evidence source</a>}
  {canWrite&&!editing&&<button type="button" className="text-teal-300 underline" onClick={edit}>Edit timeframe</button>}
  {editing&&<form className="mt-2 grid gap-2 border-t border-slate-700 pt-2" onSubmit={e=>{e.preventDefault();void save();}}>
   <label>Timeframe status<select className={input} value={report.status} onChange={e=>{const status=e.target.value as TimeframeReport["status"];setReport(p=>({...p,status,period:status==="unknown"?"":p.period}));}}><option value="estimated">Estimated</option><option value="confirmed">Confirmed by reviewer</option><option value="unknown">Research required</option></select></label>
   {report.status!=="unknown"&&<label>Project timeframe<input className={input} required maxLength={200} placeholder="March–September 2027 or 6 months" value={report.period} onChange={e=>setReport(p=>({...p,period:e.target.value}))}/></label>}
   <label>Evidence or source note<textarea className={input} maxLength={500} value={report.evidence} onChange={e=>setReport(p=>({...p,evidence:e.target.value}))}/></label>
   <label>Evidence URL (optional)<input className={input} type="url" maxLength={2000} value={report.sourceUrl} onChange={e=>setReport(p=>({...p,sourceUrl:e.target.value}))}/></label>
   <div className="flex flex-wrap gap-2"><button type="submit" className="rounded border px-3 py-2" disabled={!canWrite}>Save timeframe</button><button type="button" className="rounded border px-3 py-2" disabled={saving} onClick={()=>{setEditing(false);setMessage("");}}>Cancel</button></div>
  </form>}
  {message&&<p className="text-sm" role="status">{message}</p>}
 </div>;
}
