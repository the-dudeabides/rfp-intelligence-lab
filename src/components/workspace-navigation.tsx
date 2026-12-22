import { useEffect, useRef, useState } from "react";
import { Archive, CalendarDays, ChevronDown, Database, LayoutDashboard, Radar, Search, ShieldCheck } from "lucide-react";

export const primaryViews = ["Overview", "Opportunities", "Pursuit", "Archive"] as const;
export const supportingViews = ["Deadlines", "Qualification", "Verification", "Market intelligence", "Evidence", "Activity", "Sources"] as const;
export type WorkspaceView = typeof primaryViews[number] | typeof supportingViews[number];
const icons = {Overview:LayoutDashboard,Opportunities:Search,Pursuit:ShieldCheck,Archive,Deadlines:CalendarDays,
 Qualification:ShieldCheck,Verification:ShieldCheck,"Market intelligence":Radar,Evidence:Database,Activity:Database,Sources:Database};
const navButton="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-teal-300";

export function WorkspaceNavigation({active,onSelect}:{active:WorkspaceView;onSelect:(view:WorkspaceView)=>void}) {
 const [open,setOpen]=useState(false);
 const group=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const supporting=(supportingViews as readonly string[]).includes(active);
 useEffect(()=>{
  if(!open)return;
  const pointer=(e:PointerEvent)=>{if(!group.current?.contains(e.target as Node))setOpen(false);};
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){setOpen(false);trigger.current?.focus();}};
  document.addEventListener("pointerdown",pointer);
  document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("pointerdown",pointer);document.removeEventListener("keydown",key);};
 },[open]);
 function select(view:WorkspaceView){setOpen(false);onSelect(view);}
 return <nav className="hph-nav" aria-label="Workspace">
  <a href="https://hph-command-hub.vercel.app/">← Mission Control</a>
  {primaryViews.map(name=>{const Icon=icons[name];return <button key={name} type="button" aria-pressed={active===name}
   className={navButton} onClick={()=>select(name)}><Icon className="mr-2 inline size-4" aria-hidden="true"/>{name}</button>;})}
  <div className="hph-more" ref={group} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOpen(false);}}>
   <button ref={trigger} type="button" aria-expanded={open} aria-controls="rfp-supporting-views" aria-label="More"
    aria-pressed={supporting} className={navButton} onClick={()=>setOpen(v=>!v)}>More <ChevronDown className="inline size-4" aria-hidden="true"/></button>
   {open&&<div id="rfp-supporting-views" className="hph-more-panel" aria-label="Supporting views">
    {supportingViews.map(name=><button key={name} type="button" aria-pressed={active===name} onClick={()=>select(name)}>{name}</button>)}
   </div>}
  </div>
 </nav>;
}
