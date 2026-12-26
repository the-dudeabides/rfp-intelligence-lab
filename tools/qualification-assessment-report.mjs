// Read-only offline report; no network, registry mutation or email.
// Node 24. Use the exact same pinned release as the daily renderer.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname } from "node:path";
registerHooks({resolve(specifier,context,nextResolve){
 if(specifier.startsWith(".")&&!extname(specifier))return nextResolve(specifier+".ts",context);
 return nextResolve(specifier,context);
}});
const {parseRegistry}=await import("../src/lib/registry-model.ts");
const {registryIntegrity}=await import("../src/lib/registry-integrity.ts");
const {assessQualification,QUALIFICATION_ENGINE}=await import("../src/lib/qualification-assessment.ts");
const raw=JSON.parse(readFileSync(0,"utf8"));
if(registryIntegrity(raw).length)throw Error("Unreconciled canonical snapshot");
const data=parseRegistry(raw);
const assessments=data.opportunities.map(o=>assessQualification(data,o));
const count=items=>items.reduce((acc,v)=>(acc[v]=(acc[v]??0)+1,acc),{});
console.log(JSON.stringify({
 engine:QUALIFICATION_ENGINE,retrievedAt:data.retrievedAt,
 total:assessments.length,applicable:assessments.filter(a=>a.applicable).length,
 automated:assessments.filter(a=>a.effectiveSource==="automated").length,
 recorded:assessments.filter(a=>a.effectiveSource==="recorded").length,
 unscored:assessments.filter(a=>a.applicable&&!a.effective).length,
 notApplicable:assessments.filter(a=>!a.applicable).length,
 labels:count(assessments.map(a=>a.label)),
 coverage:count(assessments.filter(a=>a.applicable).map(a=>String(a.effective?.coverage??0))),
 records:assessments.map(a=>({id:a.id,label:a.label,applicable:a.applicable,effective:a.effective,effectiveSource:a.effectiveSource,computed:a.computed,recorded:a.recorded,gateStatuses:a.gates.map(g=>g.status),serviceAreas:a.service.matches}))
}));
