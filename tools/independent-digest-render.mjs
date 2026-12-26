// Offline renderer for the existing independent daily Gmail lane.
// Node 24, no network, secrets, send or registry writes. Read the exact
// release's files and a validated, read-only canonical snapshot via stdin.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname } from "node:path";
registerHooks({resolve(specifier,context,nextResolve){
 if(specifier.startsWith(".")&&!extname(specifier))return nextResolve(specifier+".ts",context);
 return nextResolve(specifier,context);
}});
const { renderIndependentDigest }=await import("../src/lib/hph-email.ts");
const { parseRegistry }=await import("../src/lib/registry-model.ts");
const { registryIntegrity }=await import("../src/lib/registry-integrity.ts");
const input=JSON.parse(readFileSync(0,"utf8"));
const {registry,newRecords,earlierRecords,holds,date,summary,test}=input;
const record=r=>r&&typeof r.id==="string"&&/^RFP-[A-Za-z0-9_-]{1,180}$/.test(r.id)&&["title","caveat"].every(k=>r[k]===undefined||typeof r[k]==="string");
const hold=o=>o&&["issuer","title","deadline","budget","timeline","description","caveat","source"].every(k=>typeof o[k]==="string")&&(o.international===undefined||typeof o.international==="boolean")&&(o.status===undefined||typeof o.status==="string");
if(!Array.isArray(newRecords)||!newRecords.every(record)||!Array.isArray(earlierRecords)||!earlierRecords.every(record)||!Array.isArray(holds)||!holds.every(hold)||typeof date!=="string"||typeof summary!=="string"||(test!==undefined&&typeof test!=="boolean"))throw Error("Invalid digest input");
if(registry&&registryIntegrity(registry).length)throw Error("Unreconciled canonical snapshot");
if(!registry&&(newRecords.length||earlierRecords.length))throw Error("Registered cards require the independently reconciled registry");
const data=registry?parseRegistry(registry):null;
console.log(JSON.stringify(renderIndependentDigest({data,newRecords,earlierRecords,holds,date,summary,test})));
