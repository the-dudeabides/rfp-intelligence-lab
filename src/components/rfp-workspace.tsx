import { useEffect, useState } from "react";
import { Archive, CalendarDays, Database, LayoutDashboard, Radar, Search, ShieldCheck } from "lucide-react";
import { daysLeft, lifecycle, qualificationRank, metrics, parseRegistry, safeUrl, type Registry, type Opportunity } from "@/lib/registry-model";

const sections = [{name:"Overview",icon:LayoutDashboard},{name:"Opportunities",icon:Search},{name:"Deadlines",icon:CalendarDays},{name:"Qualification",icon:ShieldCheck},{name:"Verification",icon:ShieldCheck},{name:"Archive",icon:Archive},{name:"Market intelligence",icon:Radar},{name:"Sources",icon:Database}] as const;
const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n);
const panel="rounded-xl border border-slate-800 bg-slate-900 p-5";
const btn="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-teal-300";
function Rows({rows}:{rows:string[][]}){
 return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{rows[0]?.map((c,i)=><th key={i} className="p-3 text-slate-400">{c}</th>)}</tr></thead><tbody>{rows.slice(1).map((r,i)=><tr key={i} className="border-t border-slate-800">{r.map((c,j)=><td key={j} className="p-3 align-top">{c||"Unknown"}</td>)}</tr>)}</tbody></table>{rows.length<2&&<p className="p-3 text-slate-400">No records.</p>}</div>;
}
function OpportunityList({items,now}:{items:Opportunity[];now:Date}){
 return <div className="grid gap-3">{items.map(o=>{const d=daysLeft(o.deadline,now),url=safeUrl(o.url);return <details key={o.id} className={panel}><summary className="cursor-pointer"><span className="font-semibold">{o.issuer}</span><span className="ml-2 text-xs text-teal-300">{o.state}</span><p className="mt-1 text-sm text-slate-300">{o.scope}</p><p className="mt-2 text-xs text-slate-400">{o.deadline||"Unknown deadline"} · {d===null?"Unknown date":d<0?"Recorded date past":d+" calendar days"} · {o.budget===null?"Budget unknown":money(o.budget)}</p></summary><div className="mt-4 border-t border-slate-800 pt-4 text-sm"><p>{o.notes||"No notes recorded"}</p><p className="mt-2 text-slate-400">{o.type} · {o.basis||"Unknown budget basis"} · {o.id}</p>{url&&<a className="mt-3 inline-block text-teal-300 underline" href={url} target="_blank" rel="noopener noreferrer">Official procurement source</a>}</div></details>})}{!items.length&&<p className="text-slate-400">No matching opportunities.</p>}</div>;
}
export function RfpWorkspace(){
 const [active,setActive]=useState<(typeof sections)[number]["name"]>("Overview");
 const [data,setData]=useState<Registry|null>(null);
 const [status,setStatus]=useState("Loading registry");
 const [revision,setRevision]=useState(0);
 const [query,setQuery]=useState("");
 const [filter,setFilter]=useState("All");
 const [sort,setSort]=useState("Deadline");
 const [clock,setClock]=useState(()=>Date.now());
 useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{
  const controller=new AbortController();let live=true;
  fetch("/api/registry",{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async r=>{
   if(!r.ok){if(live)setStatus(r.status===401?"Sign in required":r.status===503?"Registry configuration incomplete":r.status===403?"Use the configured application origin":"Registry unavailable");return;}
   const next=parseRegistry(await r.json());if(live){setData(next);setStatus("Connected");}
  }).catch(()=>{if(live)setStatus("Registry unavailable");});
  return()=>{live=false;controller.abort();};
 },[revision]);
 const refresh=()=>{setData(null);setStatus("Loading registry");setRevision(n=>n+1);};
 const now=new Date(clock);
 const m=data?metrics(data,now):null;
 const bucket=active==="Archive"?"Archive":active==="Verification"?"Verification":active==="Market intelligence"?"Market intelligence":"Active";
 const pool=(data?.opportunities||[]).filter(o=>lifecycle(o,now)===bucket);
 const items=pool.filter(o=>(filter==="All"||o.state===filter)&&[o.issuer,o.scope,o.notes,o.id].join(" ").toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==="Qualification"?(qualificationRank(data!,b.id)?.lower??-1)-(qualificationRank(data!,a.id)?.lower??-1):sort==="Issuer"?a.issuer.localeCompare(b.issuer):sort==="Budget"?(b.budget??-1)-(a.budget??-1):(daysLeft(a.deadline,now)??Infinity)-(daysLeft(b.deadline,now)??Infinity));
 const review=(data?.opportunities||[]).filter(o=>lifecycle(o,now)==="Active").sort((a,b)=>(daysLeft(a.deadline,now)??Infinity)-(daysLeft(b.deadline,now)??Infinity));
 return <div className="min-h-screen bg-slate-950 text-slate-100"><div className="grid min-h-screen lg:grid-cols-[210px_minmax(0,1fr)]">
 <aside className="border-b border-slate-800 p-4 lg:border-r lg:border-b-0"><div className="mb-6 flex items-center gap-3"><Radar className="size-8 text-teal-300" aria-hidden="true"/><div><p className="font-semibold">Intelligence Lab</p><p className="text-xs text-slate-400">Procurement workspace</p></div></div><nav aria-label="Workspace" className="flex flex-wrap gap-1 lg:flex-col">{sections.map(({name,icon:Icon})=><button key={name} type="button" aria-pressed={active===name} onClick={()=>{setActive(name);setFilter("All");setQuery("");}} className={btn+(active===name?" bg-teal-950 text-teal-200":"")}><Icon className="mr-2 inline size-4" aria-hidden="true"/>{name}</button>)}</nav></aside>
 <section className="min-w-0 p-5 sm:p-8"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs tracking-widest text-teal-300">RFP INTELLIGENCE</p><h1 className="mt-2 text-3xl font-semibold">{active}</h1></div><div className="flex flex-wrap items-center gap-2"><span role="status" className="text-sm text-slate-300">{status}</span><button className={btn} onClick={refresh}>Refresh</button>{data?<form action="/api/auth/logout" method="post" onSubmit={()=>setData(null)}><button className={btn}>Sign out</button></form>:<a className={btn} href="/api/auth/google">Sign in with Google</a>}</div></div>
 {!data&&<div className={panel+" mt-6"}><h2 className="font-semibold">Registry not connected</h2><p className="mt-2 text-sm text-slate-400">Sign in on the configured application domain. No cached or sample procurement data is displayed.</p></div>}
 {data&&<p className="mt-3 text-xs text-slate-400">Retrieved {new Date(data.retrievedAt).toLocaleString("en-US",{timeZone:"America/New_York"})} ET · Read-only · Recorded status is not fresh issuer verification.</p>}
 {active==="Overview"&&<><div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Active opportunities",data?review.length:undefined],["Research candidates",m?.research],["Published ceilings",m?money(m.ceiling):undefined],["Due within 7 days",m?.due]].map(([label,value])=><div key={label} className={panel}><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-2xl font-semibold">{value??"Unavailable"}</p></div>)}</div>{data&&<div className="mt-6 grid gap-4"><div className={panel}><h2 className="mb-4 font-semibold">Pipeline composition</h2>{Array.from(new Set(data.opportunities.map(o=>lifecycle(o,now)))).map(state=>{const count=data.opportunities.filter(o=>lifecycle(o,now)===state).length;return <div key={state} className="mb-3"><div className="flex justify-between text-sm"><span>{state||"Unknown"}</span><span>{count}</span></div><div className="mt-1 h-2 rounded bg-slate-800"><div className="h-full rounded bg-teal-400" style={{width:(count/Math.max(1,data.opportunities.length)*100)+"%"}}/></div></div>})}<p className="text-xs text-slate-400">Published ceilings are not expected revenue.</p></div><h2 className="font-semibold">Deadline review queue</h2><OpportunityList items={review.slice(0,5)} now={now}/></div>}</>}
 {data&&["Opportunities","Archive","Verification","Market intelligence"].includes(active)&&<div className="mt-6"><div className="mb-4 flex flex-wrap gap-2"><input aria-label="Search opportunities" className={btn+" flex-1 bg-slate-900"} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search issuer, scope or notes"/><select aria-label="Filter status" className={btn+" bg-slate-900"} value={filter} onChange={e=>setFilter(e.target.value)}>{["All",...Array.from(new Set(data.opportunities.map(o=>o.state)))].map(s=><option key={s}>{s}</option>)}</select><select aria-label="Sort opportunities" className={btn+" bg-slate-900"} value={sort} onChange={e=>setSort(e.target.value)}>{["Deadline","Issuer","Budget","Qualification"].map(s=><option key={s}>{s}</option>)}</select></div><p className="mb-3 text-sm text-slate-400">{items.length} matching records</p><OpportunityList items={items} now={now}/></div>}
 {data&&active==="Deadlines"&&<div className="mt-6"><p className="mb-4 text-sm text-slate-400">Active proposal dates only. Expired notices are available in Archive. Exact times remain as published; question and meeting deadlines require structured fields.</p><OpportunityList items={review} now={now}/></div>}
 {data&&active==="Qualification"&&<div className={panel+" mt-6"}><p className="mb-3 text-sm text-slate-400">Recorded qualification scores only; zero evidence coverage is not a scored opportunity.</p><Rows rows={data.qualification.filter((r,i)=>i===0||review.some(o=>o.id===r[0]))}/></div>}
 {data&&active==="Sources"&&<div className="mt-6 grid gap-4"><div className={panel}><h2 className="font-semibold">Source registry</h2><Rows rows={data.sources}/></div><div className={panel}><h2 className="font-semibold">Discovery runs</h2><Rows rows={data.runs}/></div></div>}
 </section></div></div>;
}
