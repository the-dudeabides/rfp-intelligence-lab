import {emptyFilters,filterOptions,type FilterKey,type OpportunityFilters} from "./opportunity-filters";
export const presetViews=["Opportunities","Pursuit","Archive"] as const;
export type PresetView=typeof presetViews[number];
export const presetSorts=["Deadline","Newest discovered","Issuer","Budget","Qualification"] as const;
export type FilterSnapshot={view:PresetView;facets:OpportunityFilters;status:string;sort:string;query:string};
export type FilterPreset={id:string;name:string;snapshot:FilterSnapshot};
export const maxPresets=30;
const prefix="rfp-filter-presets-v1:";
export const isPresetView=(v:unknown):v is PresetView=>typeof v==="string"&&(presetViews as readonly string[]).includes(v);
export const presetStorageKey=(account:string)=>/^[a-f0-9]{64}$/.test(account)?prefix+account:null;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const short=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length<=max;
export function validSnapshot(v:unknown):v is FilterSnapshot{
 if(!obj(v)||!isPresetView(v["view"])||!obj(v["facets"])||!short(v["status"],100)||!v["status"].trim()||!short(v["query"],500)||!short(v["sort"],50)||!(presetSorts as readonly string[]).includes(v["sort"]))return false;
 if(v["view"]==="Pursuit"&&(v["status"]!=="All"||v["sort"]==="Qualification"))return false;
 const facets=v["facets"];
 return (Object.keys(filterOptions) as FilterKey[]).every(k=>filterOptions[k].some(([value])=>value===facets[k]));
}
const validName=(v:unknown):v is string=>short(v,60)&&!!v.trim()&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v);
export const nameKey=(name:string)=>name.trim().toLocaleLowerCase("en-US");
export function validPreset(v:unknown):v is FilterPreset{
 return obj(v)&&typeof v["id"]==="string"&&/^[a-zA-Z0-9-]{1,80}$/.test(v["id"])&&validName(v["name"])&&validSnapshot(v["snapshot"]);
}
export function readPresets(raw:string|null):FilterPreset[]{
 if(!raw)return [];
 const parsed:unknown=JSON.parse(raw);
 if(!Array.isArray(parsed)||parsed.length>maxPresets||!parsed.every(validPreset))throw Error("Saved presets are unreadable");
 if(new Set(parsed.map(p=>p.id)).size!==parsed.length||new Set(parsed.map(p=>nameKey(p.name))).size!==parsed.length)throw Error("Saved presets are unreadable");
 return parsed;
}
export function sameSnapshot(a:FilterSnapshot|null,b:FilterSnapshot){
 return !!a&&a.view===b.view&&a.status===b.status&&a.sort===b.sort&&a.query===b.query&&(Object.keys(filterOptions) as FilterKey[]).every(k=>a.facets[k]===b.facets[k]);
}
const starter=(id:string,name:string,facets:Partial<OpportunityFilters>,sort="Deadline"):FilterPreset=>({id,name,snapshot:{view:"Opportunities",facets:{...emptyFilters,...facets},status:"All",sort,query:""}});
export const quickPresets=[
 starter("starter-international","International",{geography:"international"}),
 starter("starter-north-america","North America",{geography:"north-america"}),
 starter("starter-due","Due within 7 days",{deadline:"7"}),
 starter("starter-remote","Remote engagements",{delivery:"remote"}),
 starter("starter-marcomms","Marketing & communications",{skill:"marketing communications"}),
 starter("starter-new","Recently discovered",{discovered:"7"},"Newest discovered")
];
export function validatePresetName(name:string,existing:FilterPreset[],exclude?:string):string|null{
 if(!validName(name))return "Enter a name of 1–60 characters.";
 if(existing.some(p=>p.id!==exclude&&nameKey(p.name)===nameKey(name)))return "A preset with this name already exists.";
 return null;
}
