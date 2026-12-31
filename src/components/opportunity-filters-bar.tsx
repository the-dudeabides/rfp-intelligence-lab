import { useId, useState, type ReactNode } from "react";
import { activeFilterCount, emptyFilters, filterOptions, type OpportunityFilters, type FilterKey } from "@/lib/opportunity-filters";
const names:Record<FilterKey,string>={geography:"Geography",deadline:"Deadline window",budget:"Working budget",quality:"Research status",skill:"Service area",delivery:"Delivery model",discovered:"Discovery date",duration:"Engagement duration"};
export function OpportunityFiltersBar({filters,onChange,query,onClear,children,leading}:{filters:OpportunityFilters;onChange:(f:OpportunityFilters)=>void;query:string;onClear:()=>void;children?:ReactNode;leading?:ReactNode}){
 const [open,setOpen]=useState(false);
 const filterId=useId();
 const count=activeFilterCount(filters);
 return <div className="mb-4 mt-4 space-y-3 rounded-lg border border-border p-3">
  {leading}
  <div className="flex flex-wrap items-center gap-2">{children}
   <button type="button" className="rounded-md border border-border px-3 py-2 text-sm" aria-expanded={open} aria-controls={filterId} onClick={()=>setOpen(!open)}>Filters{count?" ("+count+")":""}</button>
   {(count>0||query)&&<button type="button" className="rounded-md border border-border px-3 py-2 text-sm" onClick={onClear}>Clear filters</button>}
  </div>
  {count>0&&<div className="flex flex-wrap gap-1.5" aria-label="Applied filters">{(Object.keys(filterOptions) as FilterKey[]).filter(k=>filters[k]!=="all").map(k=><button type="button" key={k} className="rounded-full border border-[#b9a93c] bg-[#f4efcd] px-2 py-1 text-xs text-[#29230a]" aria-label={"Remove "+names[k]+" filter"} onClick={()=>onChange({...filters,[k]:"all"})}>{filterOptions[k].find(([v])=>v===filters[k])?.[1]} ×</button>)}</div>}
  {open&&<div id={filterId} className="space-y-2">
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{(Object.keys(filterOptions) as FilterKey[]).map(key=><label key={key} className="min-w-0 text-sm font-medium">{names[key]}<select aria-label={names[key]} className="mt-1 block w-full rounded-md border border-border bg-background px-2 py-2 text-sm font-normal text-foreground" value={filters[key]} onChange={e=>onChange({...filters,[key]:e.target.value})}>{filterOptions[key].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>)}</div>
   <p className="text-xs text-muted-foreground">Geography is based on recorded delivery evidence; Canada is in North America. Budget uses reported amounts or the lower published range (annual/optional limits excluded). Services reflect scope signals, not staffing headcount. Delivery and duration are unspecified unless supported. Discovery date is the original recorded intake run.</p>
   {count>0&&<button type="button" className="text-sm underline" onClick={()=>onChange({...emptyFilters})}>Reset advanced filters</button>}
  </div>}
 </div>;
}


