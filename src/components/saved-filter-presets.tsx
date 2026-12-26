import {useEffect,useState} from "react";
import {maxPresets,presetStorageKey,quickPresets,readPresets,sameSnapshot,validSnapshot,validatePresetName,type FilterPreset,type FilterSnapshot} from "@/lib/saved-filter-presets";

const control="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2";
type Editor={kind:"save"}|{kind:"rename";id:string};
export function SavedFilterPresets({account,current,onApply}:{account:string;current:FilterSnapshot|null;onApply:(s:FilterSnapshot)=>void}){
 const key=presetStorageKey(account);
 const [presets,setPresets]=useState<FilterPreset[]>([]);
 const [ready,setReady]=useState(false);
 const [storageError,setStorageError]=useState("");
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [manage,setManage]=useState(false);
 const [editor,setEditor]=useState<Editor|null>(null);
 const [name,setName]=useState("");
 useEffect(()=>{
  const load=()=>{
   if(!key)return;
   try{setPresets(readPresets(window.localStorage.getItem(key)));setStorageError("");}
   catch{setPresets([]);setStorageError("Saved presets are unavailable in this browser. Existing preferences have not been replaced.");}
   setReady(true);
  };
  load();const sync=(e:StorageEvent)=>{if(e.key===key||e.key===null)load();};
  window.addEventListener("storage",sync);return()=>window.removeEventListener("storage",sync);
 },[key]);
 const canSave=ready&&!!key&&!storageError;
 const snapshotReady=current!==null&&validSnapshot(current);
 const write=(change:(latest:FilterPreset[])=>FilterPreset[],success:string)=>{
  if(!key||!canSave)return;
  setError("");setMessage("");
  try{
   const latest=readPresets(window.localStorage.getItem(key));
   const next=change(latest);
   window.localStorage.setItem(key,JSON.stringify(next));
   setPresets(next);setMessage(success);setEditor(null);setName("");
  }catch(e){setError(e instanceof Error&&["A preset with this name already exists.","Enter a name of 1–60 characters.","You can save up to 30 presets.","Preset no longer exists."].includes(e.message)?e.message:"Could not save presets. Your previous presets were not changed.");}
 };
 const apply=(p:FilterPreset)=>{setEditor(null);setError("");setMessage(p.name+" applied.");onApply(p.snapshot);};
 const selected=presets.find(p=>sameSnapshot(current,p.snapshot))??quickPresets.find(p=>sameSnapshot(current,p.snapshot));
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
 return <section className="mb-3 flex flex-col gap-2 rounded-lg border border-border bg-background p-3" aria-label="Saved filter views">
  <div className="flex flex-wrap items-center gap-2">
   <label htmlFor="rfp-saved-presets" className="text-sm font-semibold">Saved views</label>
   <select id="rfp-saved-presets" aria-label="Saved filter presets" className={control+" min-w-[10rem] max-w-full"} value={selected?.id??""} onChange={e=>{const p=[...presets,...quickPresets].find(p=>p.id===e.target.value);if(p)apply(p);}}>
    <option value="">Choose a view</option>
    {presets.length>0&&<optgroup label="Your saved views">{presets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
    <optgroup label="Quick views">{quickPresets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
   </select>
   <button type="button" className={control+" disabled:opacity-50"} disabled={!canSave||!snapshotReady} onClick={()=>{setEditor({kind:"save"});setName("");setError("");setMessage("");}}>Save current view</button>
   <button type="button" className={control} aria-expanded={manage} onClick={()=>setManage(v=>!v)}>Manage presets</button>
  </div>
  <p className="text-xs text-muted-foreground">Personal presets are saved in this browser for your signed-in account.</p>
  {storageError&&<p role="alert" className="text-sm text-amber-700">{storageError}</p>}
  {editor&&<form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();submit();}}>
   <label className="text-sm font-medium" htmlFor="rfp-preset-name">{editor.kind==="rename"?"Rename preset":"Preset name"}</label>
   <input autoFocus id="rfp-preset-name" className={control} maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. International strategy"/>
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
