import {planInsert,planRevision,planZeroRun,type Snapshot,type InsertBundle,type RevisionBundle} from "./ingestion-planner";
import {registryIntegrity} from "./registry-integrity";
export type Command={kind:"insert";bundle:InsertBundle}|{kind:"revision";bundle:RevisionBundle}|{kind:"zero";row:(string|number)[]};
export type Principal={subject:string;scope:string[]};
export type Request={requestId:string;windowId:string;fence:number;command:Command};
export type Outcome={status:"COMMITTED"|"NOOP"|"BLOCKED"|"UNKNOWN";reason:string};
type Receipt={payload:string;outcome:Outcome};
export type State={snapshot:Snapshot;mode:"paused"|"manual"|"intelligence";owner:string;windowId:string;fence:number;expiresAt:number;receipts:Map<string,Receipt>};
export interface AtomicStore {
 // Adapter must guarantee serializable durable transactions, atomic state + receipt commit, rollback on error.
 transaction<T>(fn:(state:State)=>T):Promise<T>;
}
const blocked=(reason:string):Outcome=>({status:"BLOCKED",reason});
export async function ingest(store:AtomicStore,principal:Principal|null,request:Request,clock:()=>number):Promise<Outcome>{
 if(!principal||!principal.scope.includes("registry:ingest")||!principal.subject)return blocked("Unauthorized");
 if(!request||!/^[-a-zA-Z0-9_]{8,128}$/.test(request.requestId)||!Number.isSafeInteger(request.fence)||!request.command)return blocked("Invalid request");
 // Internal typed command only; external HTTP payload validation and authentication must precede this function.
 const payload=JSON.stringify(request.command);
 try{return await store.transaction(state=>{
 if(state.mode!=="intelligence"||state.owner!==principal.subject||state.windowId!==request.windowId||state.fence!==request.fence||state.expiresAt<=clock())return blocked("Writer window unavailable");
 if(registryIntegrity(state.snapshot).length)return blocked("Registry integrity failed");
 const key=JSON.stringify([principal.subject,request.requestId]),prior=state.receipts.get(key);
 if(prior)return prior.payload===payload?{status:"NOOP",reason:"Committed request receipt"}:blocked("Request ID conflict");
 const cmd=request.command;
 const plan=cmd.kind==="insert"?planInsert(state.snapshot,cmd.bundle):cmd.kind==="revision"?planRevision(state.snapshot,cmd.bundle):cmd.kind==="zero"?planZeroRun(state.snapshot,cmd.row):null;
 if(!plan||plan.status==="BLOCKED")return blocked(plan?.reason??"Unsupported command");
 const next=structuredClone(state.snapshot);
 if("replacement" in plan&&plan.replacement){const r=plan.replacement;next.opportunities=next.opportunities.map((row,i)=>i&&row[0]===r.id?r.row.slice():row);}
 for(const a of plan.appends)next[a.target].push(a.row.slice());
 if(registryIntegrity(next).length)return blocked("Post-plan integrity failed");
 if(state.expiresAt<=clock())return blocked("Writer window expired");
 const outcome:Outcome={status:plan.status==="IDENTICAL_NOOP"?"NOOP":"COMMITTED",reason:plan.reason};
 state.snapshot=next;state.receipts.set(key,{payload,outcome});return outcome;
 });}catch{return {status:"UNKNOWN",reason:"Transaction result unconfirmed; reconcile by original request ID"};}
}
