import {maxPresets,nameKey,readPresets,sameSnapshot,type FilterPreset} from "./saved-filter-presets";
export type PreferenceState={revision:number;presets:FilterPreset[]};
export const preferenceConflict="Presets changed on another device. Review the refreshed list and retry.";
export class PreferenceConflict extends Error {constructor(public state:PreferenceState){super(preferenceConflict);}}
function parseState(body:unknown):PreferenceState{
 if(!body||typeof body!=="object")throw Error("Invalid preferences");
 const r=body as Record<string,unknown>;
 if(typeof r['revision']!=="number"||!Number.isInteger(r['revision'])||r['revision']<0||!Array.isArray(r['presets']))throw Error("Invalid preferences");
 return {revision:r['revision'],presets:readPresets(JSON.stringify(r['presets']))};
}
export async function loadAccountPresets(account:string):Promise<PreferenceState>{
 const r=await fetch("/api/registry/presets",{credentials:"same-origin",cache:"no-store",headers:{"X-RFP-Preference-Account":account}});
 if(!r.ok)throw Error(r.status===401||r.status===403?"Sign in again to sync presets.":"Account presets unavailable. Try again.");
 return parseState(await r.json());
}
export async function saveAccountPresets(account:string,revision:number,presets:FilterPreset[]):Promise<PreferenceState>{
 const r=await fetch("/api/registry/presets",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json","X-RFP-Preference-Account":account},body:JSON.stringify({revision,presets})});
 if(r.status===409)throw new PreferenceConflict(parseState(await r.json()));
 if(!r.ok)throw Error(r.status===401||r.status===403?"Sign in again to sync presets.":"Could not sync presets. Your previous presets were not replaced.");
 return parseState(await r.json());
}
// Preserve distinct older device versions without overwriting the account list.
export function mergeLegacyPresets(server:FilterPreset[],legacy:FilterPreset[]):FilterPreset[]{
 const next=[...server];
 for(const preset of legacy){
  if(next.some(p=>p.id===preset.id&&p.name===preset.name&&sameSnapshot(p.snapshot,preset.snapshot)))continue;
  if(next.some(p=>nameKey(p.name)===nameKey(preset.name)&&sameSnapshot(p.snapshot,preset.snapshot)))continue;
  let name=preset.name,id=preset.id,n=1;
  while(next.some(p=>nameKey(p.name)===nameKey(name))){
   const suffix=n===1?" (device)":" (device "+n+")";
   name=preset.name.slice(0,60-suffix.length).trimEnd()+suffix;n++;
   if(next.some(p=>p.name===name&&sameSnapshot(p.snapshot,preset.snapshot)))break;
  }
  if(next.some(p=>p.name===name&&sameSnapshot(p.snapshot,preset.snapshot)))continue;
  if(next.some(p=>p.id===id)||id.startsWith("starter-"))id=crypto.randomUUID();
  if(next.length>=maxPresets)throw Error("Your account has 30 presets. Free up space to import older device presets.");
  next.push({...preset,id,name});
 }
 return next;
}
