import { assessQualification } from "@/lib/qualification-assessment";
import type { Opportunity, Registry } from "@/lib/registry-model";
export function QualificationDetails({opportunity,data,now}:{opportunity:Opportunity;data:Registry;now:Date}){
 const a=assessQualification(data,opportunity,now);
 return <section className="mt-3 space-y-2 rounded-lg border border-border p-3 text-sm" aria-label="Qualification assessment">
  <h4 className="font-semibold">Qualification assessment</h4>
  <p className="font-medium">{a.label}</p>
  {!a.applicable?<p className="text-xs text-muted-foreground">{a.reason}</p>:<>
    <p className="text-xs text-muted-foreground">{a.service.evidence}</p>
    {a.effective&&<p data-testid="effective-qualification-score" className="font-medium">{`Score range: ${a.effective.lower}–${a.effective.upper} · ${a.effective.coverage}% evidence coverage · ${a.effectiveSource==="recorded"?"Recorded":"Automated"} · ${a.effective.gate} · ${a.effective.tier}`}</p>}
    {!a.effective&&<p>Not scored: insufficient evidence.</p>}
    {a.recorded&&a.effectiveSource!=="recorded"&&<p className="text-xs text-muted-foreground">Prior recorded assessment preserved: {a.recorded.lower}–{a.recorded.upper} · {a.recorded.coverage}% evidence · {a.recorded.gate} · {a.recorded.tier}</p>}
    {a.computed&&a.effectiveSource==="recorded"&&JSON.stringify(a.computed)!==JSON.stringify(a.recorded)&&<p className="text-xs text-muted-foreground">Automated assessment: {a.computed.lower}–{a.computed.upper} · {a.computed.coverage}% evidence; recorded assessment takes precedence.</p>}
    <details className="text-xs">
     <summary className="cursor-pointer font-medium">Scoring evidence and verification gaps</summary>
     <ul className="mt-2 list-disc space-y-1 pl-4">{a.gates.map(g=><li key={g.name}><strong>{g.name}: {g.status}</strong> — {g.evidence}</li>)}</ul>
     <ul className="mt-2 list-disc space-y-1 pl-4">{a.criteria.map(c=><li key={c.name}><strong>{c.name} ({c.weight}%): {c.rating===null?"Unknown":c.rating+"/5"}</strong> — {c.evidence}</li>)}</ul>
     <p className="mt-2 text-muted-foreground">Unknown criteria are not zeros. No automated pursuit decision.</p>
    </details>
  </>}
 </section>;
}
