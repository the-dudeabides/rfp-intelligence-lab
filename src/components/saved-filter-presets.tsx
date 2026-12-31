import {useEffect,useId,useRef,useState} from "react";
import {maxPresets,presetStorageKey,quickPresets,readPresets,sameSnapshot,validSnapshot,validatePresetName,type FilterPreset,type FilterSnapshot,type PresetView} from "@/lib/saved-filter-presets";

import {loadAccountPresets,saveAccountPresets,mergeLegacyPresets,PreferenceConflict,type PreferenceState} from "@/lib/account-filter-presets";

const control="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2";
type Editor={kind:"save"}|{kind:"rename";id:string};
export function SavedFilterPresets({account,current,view=current?.view??"Opportunities",onApply}:{account:string;view?:PresetView;current:FilterSnapshot|null;onApply:(s:FilterSnapshot)=>void}){
 const key=presetStorageKey(account);
 const selectId=useId(),editorId=useId();
 const starters=quickPresets.filter(p=>p.snapshot.view===view);
 const [state,setState]=useState<PreferenceState|null>(null);
 const presets=state?.presets??[];
 const [busy,setBusy]=useState(false);
 const [storageError,setStorageError]=useState("");
 const [migrationWarning,setMigrationWarning]=useState("");
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [manage,setManage]=useState(false);
 const [editor,setEditor]=useState<Editor|null>(null);
 const [name,setName]=useState("");
 const mounted=useRef(false),inFlight=useRef(false);
 const refreshRef=useRef<()=>void>(()=>{});
 useEffect(()=>{
  mounted.current=true;
  const refresh=async()=>{
   if(!key||inFlight.current)return;
   inFlight.current=true;setBusy(true);setStorageError("");
   try{
    let latest=await loadAccountPresets(account);
    if(!mounted.current)return;
    setState(latest);
    // Only read legacy browser storage, never write new presets to it.
    let raw:string|null=null;
    try{raw=window.localStorage.getItem(key);}catch{/* browser storage is optional */}
    if(raw){
     try{
      const local=readPresets(raw);
      const merged=mergeLegacyPresets(latest.presets,local);
      if(merged.length!==latest.presets.length)latest=await saveAccountPresets(account,latest.revision,merged);
      if(!mounted.current)return;
      setState(latest);
      if(window.localStorage.getItem(key)===raw)window.localStorage.removeItem(key);
      setMigrationWarning("");
     }catch(e){
      if(!mounted.current)return;
      if(e instanceof PreferenceConflict)setState(e.state);
      setMigrationWarning("Older browser presets have not yet been imported. They remain on this device. Retry sync; if the list is full, delete a preset first.");
     }
    }else setMigrationWarning("");
   }catch(e){
    if(mounted.current){setState(null);setStorageError(e instanceof Error?e.message:"Account presets unavailable. Try again.");}
   }finally{inFlight.current=false;if(mounted.current)setBusy(false);}
  };
  refreshRef.current=()=>{void refresh();};
  void refresh();const focus=()=>{void refresh();};
  const visible=()=>{if(document.visibilityState==="visible")focus();};
  window.addEventListener("focus",focus);document.addEventListener("visibilitychange",visible);
  return()=>{mounted.current=false;window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",visible);};
 },[account,key]);
 const canSave=!!state&&!!key&&!storageError&&!busy;
 const snapshotReady=current!==null&&validSnapshot(current);
 const write=async(change:(latest:FilterPreset[])=>FilterPreset[],success:string)=>{
  if(!key||!canSave||!state||inFlight.current)return;
  inFlight.current=true;setBusy(true);setError("");setMessage("");
  try{
   const next=change(state.presets);
   const saved=await saveAccountPresets(account,state.revision,next);
   if(mounted.current){setState(saved);setMessage(success);setEditor(null);setName("");}
  }catch(e){
   if(mounted.current){
    if(e instanceof PreferenceConflict)setState(e.state);
    setError(e instanceof Error?e.message:"Could not sync presets. Try again.");
   }
  }finally{inFlight.current=false;if(mounted.current)setBusy(false);}
 };
 const apply=(p:FilterPreset)=>{setEditor(null);setError("");setMessage("");onApply(p.snapshot);};
 const selected=presets.find(p=>sameSnapshot(current,p.snapshot))??starters.find(p=>sameSnapshot(current,p.snapshot));
 const submit=()=>{
  if(!editor)return;
  const trimmed=name.trim();
  if(editor.kind==="save"&&current&&snapshotReady){
   const snapshot=current;
   write(latest=>{
    const invalid=validatePresetName(trimmed,latest);if(invalid)throw Error(invalid);
    if(latest.length>=maxPresets)throw Error("You can save up to 30 presets.");
    return [...latest,{id:crypto.randomUUID(),name:trimmed,snapshot}];
   },"Preset saved.");
  }else if(editor.kind==="rename"){
   const id=editor.id;
   write(latest=>{
    if(!latest.some(p=>p.id===id))throw Error("Preset no longer exists.");
    const invalid=validatePresetName(trimmed,latest,id);if(invalid)throw Error(invalid);
    return latest.map(p=>p.id===id?{...p,name:trimmed}:p);
   },"Preset renamed.");
  }
 };
 return <section className="flex min-w-0 flex-col gap-2 border-b border-border pb-3" aria-label="Saved filter views">
  <div className="flex flex-wrap items-center gap-2">
   <label htmlFor={selectId} className="text-sm font-semibold">Saved views</label>
   <select id={selectId} aria-label="Saved filter presets" className={control+" min-w-0 max-w-full sm:min-w-[10rem]"} value={selected?.id??""} onChange={e=>{const p=[...presets,...starters].find(p=>p.id===e.target.value);if(p)apply(p);}}>
    <option value="">Choose a view</option>
    {presets.length>0&&<optgroup label="Your saved views">{presets.map(p=><option key={p.id} value={p.id}>{p.name}{p.snapshot.view!==view?" · "+p.snapshot.view:""}</option>)}</optgroup>}
    {starters.length>0&&<optgroup label="Quick views">{starters.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
   </select>
   <button type="button" className={control+" disabled:opacity-50"} disabled={!canSave||!snapshotReady} onClick={()=>{setEditor({kind:"save"});setName("");setError("");setMessage("");}}>Save current view</button>
   <button type="button" className={control} aria-expanded={manage} onClick={()=>setManage(v=>!v)}>Manage presets</button>
   <span className="text-xs text-muted-foreground" aria-live="polite">{busy?"Syncing…":state?"Synced across devices":""}</span>
  </div>
  {storageError&&<p role="alert" className="text-sm text-amber-700">{storageError}</p>}
  {migrationWarning&&<p role="alert" className="text-sm text-amber-700">{migrationWarning}</p>}
  {(storageError||migrationWarning)&&<button type="button" className={control+" self-start"} disabled={busy} onClick={()=>refreshRef.current()}>Retry sync</button>}
  {editor&&<form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();submit();}}>
   <label className="text-sm font-medium" htmlFor={editorId}>{editor.kind==="rename"?"Rename preset":"Preset name"}</label>
   <input autoFocus id={editorId} className={control} maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. International strategy"/>
   <button type="submit" className={control} disabled={!canSave||!name.trim()}>{editor.kind==="rename"?"Rename":"Save preset"}</button>
   <button type="button" className={control} onClick={()=>{setEditor(null);setError("");}}>Cancel</button>
  </form>}
  {manage&&<div className="space-y-2">
    {presets.length===0?<p className="text-sm text-muted-foreground">No personal presets saved yet.</p>:<ul className="divide-y divide-border">{presets.map(p=><li key={p.id} className="flex flex-wrap items-center gap-2 py-2"><span className="min-w-0 flex-1 break-words text-sm font-medium">{p.name} <span className="font-normal text-muted-foreground">· {p.snapshot.view}</span></span>
     <button type="button" className={control} aria-label={"Apply "+p.name} onClick={()=>apply(p)}>Apply</button>
     <button type="button" className={control+" disabled:opacity-50"} aria-label={"Update "+p.name+" from current view"} disabled={!canSave||!snapshotReady} onClick={()=>{if(current&&snapshotReady)write(latest=>{if(!latest.some(x=>x.id===p.id))throw Error("Preset no longer exists.");return latest.map(x=>x.id===p.id?{...x,snapshot:current}:x);},"Preset updated.");}}>Update</button>
     <button type="button" className={control} aria-label={"Rename "+p.name} disabled={!canSave} onClick={()=>{setEditor({kind:"rename",id:p.id});setName(p.name);setError("");}}>Rename</button>
     <button type="button" className={control} aria-label={"Delete "+p.name} disabled={!canSave} onClick={()=>write(latest=>latest.filter(x=>x.id!==p.id),"Preset deleted.")}>Delete</button>
    </li>)}</ul>}
  </div>}
  {error&&<p role="alert" className="text-sm text-amber-700">{error}</p>}{message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
 </section>;
}

