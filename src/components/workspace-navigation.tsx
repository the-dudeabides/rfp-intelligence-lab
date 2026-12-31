import { Archive, CalendarDays, Database, FileText, LayoutDashboard, Radar, Search, ShieldCheck } from "lucide-react";

export const primaryViews=["Overview","Opportunities","Pursuit","Proposals","Calendar","Archive"] as const;
export const supportingViews=["Qualification","Verification","Market intelligence","Evidence","Activity","Sources"] as const;
export type WorkspaceView=typeof primaryViews[number]|typeof supportingViews[number];
const icons={Overview:LayoutDashboard,Opportunities:Search,Pursuit:ShieldCheck,Proposals:FileText,Calendar:CalendarDays,Archive};
const navButton="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-teal-300";
export function WorkspaceNavigation({active,onSelect,operatorMode=false}:{active:WorkspaceView;onSelect:(view:WorkspaceView)=>void;operatorMode?:boolean}){
 return <>
  <nav className="hph-nav" aria-label="Workspace">
   <a href="https://hph-command-hub.vercel.app/">← Mission Control</a>
   {primaryViews.map(name=>{const Icon=icons[name];return <button key={name} type="button" aria-pressed={active===name} className={navButton} onClick={()=>onSelect(name)}><Icon className="mr-2 inline size-4" aria-hidden="true"/>{name}</button>;})}
  </nav>
  {operatorMode&&<nav className="hph-nav flex-wrap" aria-label="Operational diagnostics"><a href="/">Exit diagnostics</a>{supportingViews.map(name=>{const Icon=name==="Verification"||name==="Qualification"?ShieldCheck:name==="Market intelligence"?Radar:Database;return <button key={name} type="button" aria-pressed={active===name} className={navButton} onClick={()=>onSelect(name)}><Icon className="mr-2 inline size-4" aria-hidden="true"/>{name}</button>;})}</nav>}
 </>;
}
