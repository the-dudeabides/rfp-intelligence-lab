import { withAuthoritativeCanonicalMutation } from "./canonical-mutation.server";
import { runWriterSafetyPreflight } from "./writer-safety-preflight.server";
import { writerAuthorityConfigFromEnv } from "./writer-authority.server";
import { createSupabaseDiscoveryIntakeAuthorityStore } from "./discovery-intake-authority.server";
import { CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID } from "./acceptance-infrastructure.server";
import type { RegistryConfig } from "./registry-config.server";
import { batchWrite, bookRead, decodeIntake, project, receiptValid, requireProof, same, seal, validateBook, planFor } from "./coordinator-book.server";
import { machineAccessToken, updateIntakeStatusRow, discoveryRunManifestMap, parseWriterCoordinationRows } from "./sheets-registry.server";
import { buildDigestPlanSheetRow, digestPlanRowValues } from "./digest-plan-sheets.server";
import { baselineCheck, fixture, isolated, type Cert } from "./act05-fixture.server";

export type CoordinatorOutcome = {
  processed: number;
  committed: number;
  noop: number;
  rejected: number;
  blocked: boolean;
  leaseFence: number | null;
  writerAuthority: string;
  writerAuthorityProductionReady: boolean;
  notes: string[];
};


export function findReceiptInRows(rows:unknown[][],principal:string,requestId:string){
  const hits=rows.slice(1).filter(r=>r[1]===requestId);
  requireProof(hits.length<=1 && (!hits.length || hits[0]![0]===principal),"receipt identity");
  return hits[0]??null;
}

export async function lookupMutationReceipt(config:RegistryConfig,principal:string,requestId:string,env:unknown=process.env){
  const token=await machineAccessToken(config);
  requireProof(token,"provider unavailable");
  const b=await bookRead(config.sheet,token);
  const snapshot=validateBook(b);
  const r=findReceiptInRows(b["Mutation receipts"]!,principal,requestId);
  if(!r) return null;
  const q=b["Discovery intake"]!.slice(1).find(x=>x[2]===requestId);
  requireProof(q && q[6]==="COMMITTED" && await receiptValid(writerAuthorityConfigFromEnv(env).supabaseServiceKey,config.sheet,q,r),"unsigned or incomplete receipt");
  const cmd=decodeIntake(q).command;
  requireProof(planFor(snapshot,cmd).status==="IDENTICAL_NOOP","projection changed; reconcile history");
  return {status:"COMMITTED",reason:"Verified authoritative commit",recordedAt:String(r[5])};
}

export type IngestionCoordinatorOptions={allowIsolatedMemoryAuthority?:boolean;scope?:{requestId:string;digest:string;expected:import('./coordinator-book.server').Book;fresh:()=>Promise<void>}};
export async function runIngestionCoordinator(config:RegistryConfig,clock=()=>Date.now(),env:unknown=process.env,_options:IngestionCoordinatorOptions={}){
  return execute(config,clock,env,undefined,_options.scope);
}
export async function certifyFixture(config:RegistryConfig,env:unknown,cert:Cert){
  return execute(config,Date.now,env,cert);
}
async function execute(config:RegistryConfig,clock:()=>number,env:unknown,cert?:Cert,scope?:IngestionCoordinatorOptions['scope']):Promise<CoordinatorOutcome>{
  const result:CoordinatorOutcome={processed:0,committed:0,noop:0,rejected:0,blocked:false,leaseFence:null,writerAuthority:"denied",writerAuthorityProductionReady:false,notes:[]};
  const fail=(e:unknown)=>{
    result.blocked=true;
    result.notes.push(e instanceof Error && e.message.startsWith("ACT05 ")?e.message:"Provider failure; reconcile before retry");
    return result;
  };
  try {
    const sheet=config.sheet;
    if(cert) requireProof(isolated(config,env),"isolation");
    else requireProof(config.writeEnabled && config.writerMode==="intelligence" && sheet===CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID &&
      writerAuthorityConfigFromEnv(env).supabaseUrl.replace(/\/$/,"")==="https://knlbupzwcehswsuaffpj.supabase.co","production binding");
    const token=await machineAccessToken(config);
    requireProof(token,"machine token unavailable");
    const read=async()=>{const b=await bookRead(sheet,token);validateBook(b);return b;};
    if(cert?.step==="baseline"){
      await baselineCheck(await read(),token,cert);
      result.notes.push("baseline verified");
      return result;
    }
    const pf=await runWriterSafetyPreflight(env,config,{requireOperationalSupabase:true,requireKnownAdministrativePause:true,relaxedWriterMode:!!cert,requireWriteback:!cert});
    requireProof(pf.ok && pf.writerAuthorityProductionReady && pf.administrativePause===false,"paused or unavailable");
    const {authority,authorityConfig}=pf;
    const key=authorityConfig.supabaseServiceKey;
    result.writerAuthority=authority.implementationLabel();
    result.writerAuthorityProductionReady=true;
    const acquired=await authority.tryAcquire({mode:"intelligence",owner:"worker-"+crypto.randomUUID(),windowId:"window-"+crypto.randomUUID(),ttlMs:180000,now:clock()});
    requireProof(acquired.ok,"worker excluded");
    const {session}=acquired;
    result.leaseFence=session.fence;
    const verify=async()=>requireProof(await authority.verify(session,clock()),"lost fence");
    try{
      let b=await read();
      const idle=parseWriterCoordinationRows(b["Writer coordination"]!);
      requireProof(idle && !idle.owner && !idle.windowId && b["Writer coordination"]!.length===2,"busy advisory");
      // No advisory writes. Supabase is the sole lease and fence.
      if(cert){
        await baselineCheck(b,token,cert);
        const f=fixture(cert.kind);
        if(cert.step==="prepare"){
          await verify();
          const q=await queueDiscoveryIntake(config,f.id,f.raw,f.payload,f.digest,{env});
          requireProof(q.status==="queued","fixture not fresh");
          const expected=structuredClone(b);
          expected["Discovery intake"]!.push([f.id,f.payload.discoveryRunId,f.payload.requestId,f.payload.submittedAt,f.payload.kind,f.raw,"PENDING","","discovery"]);
          b=await read();
          requireProof(same(b,expected),"queue readback");
        }
      }
      const fresh=async()=>{requireProof(same(await read(),b),"workbook moved");await verify();};
      const runs=new Set<string>();
      const jobs=b["Discovery intake"]!.map((r,i)=>({r,i})).filter(({r,i})=>i && (cert?r[0]===fixture(cert.kind).id:
        ["PENDING","PROCESSING"].includes(String(r[6])) || (r[6]==="COMMITTED" && !findReceiptInRows(b["Mutation receipts"]!,"coordinator",String(r[2]))))).slice(0,20);
      if(scope){
        requireProof(jobs.length===1 && same(b,scope.expected) && jobs[0]!.r[2]===scope.requestId &&
          decodeIntake(jobs[0]!.r).digest===scope.digest,"scoped queue changed");
        await scope.fresh();
      }
      if(cert) requireProof(jobs.length===1,"fixture scope");
      for(const {i} of jobs){
        const row=b["Discovery intake"]![i]!;
        const {command,digest,requestId,discoveryRunId}=decodeIntake(row);
        const status=async(state:string,outcome:string,reason:string)=>{
          await fresh();
          const processedAt=new Date(clock()).toISOString();
          const expected=row.slice(0,6).concat(state,outcome,"coordinator",processedAt);
          if(reason) expected.push(reason);
          requireProof(await updateIntakeStatusRow(config,token,i+1,{status:state,outcome,principal:"coordinator",processedAt,rejectionReason:reason}),"status write");
          b["Discovery intake"]![i]=expected;
          requireProof(same(await read(),b),"status readback");
        };
        await verify();
        const claim=await createSupabaseDiscoveryIntakeAuthorityStore(authorityConfig).claim({requestId,discoveryRunId,payloadDigest:digest,workerOwner:session.owner,now:clock()});
        requireProof(!claim.ok && claim.alreadyCompleted && claim.status==="COMPLETED" && claim.intakeId===row[0],"unconfirmed or conflicting DB claim");
        const receipt=findReceiptInRows(b["Mutation receipts"]!,"coordinator",requestId);
        const {plan,next,data}=project(b,command);
        if(cert && cert.step==="prepare") requireProof(plan.status===(cert.kind==="insert"?"INSERT":"UPDATE"),"unexpected fixture plan");
        const marker=await seal(key,sheet,"prepared",row.slice(0,6));
        result.processed++;
        if(receipt) requireProof(await receiptValid(key,sheet,row,receipt) && plan.status==="IDENTICAL_NOOP","unproven receipt");
        if(row[6]==="PROCESSING") requireProof(row[10]===marker,"unbound processing");
        if(row[6]==="PENDING"){
          requireProof(!receipt && plan.status!=="IDENTICAL_NOOP","unproven existing projection");
          if(plan.status==="BLOCKED"){
            await status("REJECTED","BLOCKED",plan.reason);
            result.rejected++;
            throw new Error("ACT05 plan rejected");
          }
          await status("PROCESSING","",marker);
        }
        requireProof(plan.status!=="BLOCKED","stale or partial projection");
        if(cert?.step==="prepare"){result.notes.push("prepared");return result;}
        next["Discovery intake"]=b["Discovery intake"]!;
        await fresh();
        const canonical=await withAuthoritativeCanonicalMutation(authority,session,requestId,clock,async()=>{
          if(receipt || row[6]==="COMMITTED" || !data.length) return false;
          await fresh();
          const operational=await runWriterSafetyPreflight(env,config,{requireOperationalSupabase:true,requireKnownAdministrativePause:true,relaxedWriterMode:!!cert,requireWriteback:!cert});
          if(!operational.ok || operational.administrativePause!==false) return false;
          await verify();
          if(scope){ await scope.fresh(); await verify(); }
          if(!await batchWrite(sheet,token,data)) return false;
          const observed=await read();
          await verify();
          return same(observed,next) && planFor(validateBook(observed),command).status==="IDENTICAL_NOOP";
        });
        requireProof(canonical.outcome==="committed" || canonical.outcome==="committed_replay","mutation "+canonical.outcome);
        if(canonical.outcome==="committed_replay"){
          requireProof(plan.status==="IDENTICAL_NOOP","replay projection mismatch");
          result.noop++;
        }else result.committed++;
        b=next;
        await fresh();
        if(cert?.step==="commit"){result.notes.push("committed before receipt");return result;}
        if(!receipt){
          const at=new Date(clock()).toISOString();
          const proof=await seal(key,sheet,"commit",[...row.slice(0,6),at]);
          const terminal=["coordinator",requestId,digest,"COMMITTED",proof,at];
          const receipts=b["Mutation receipts"]!;
          await verify();
          requireProof(await batchWrite(sheet,token,[{range:"'Mutation receipts'!A"+(receipts.length+1),values:[terminal]}]),"receipt write");
          receipts.push(terminal);
          requireProof(same(await read(),b),"receipt readback");
        }
        if(row[6]!=="COMMITTED") await status("COMMITTED","COMMITTED","");
        if(command.kind==="insert") runs.add(discoveryRunId);
      }
      if(!cert) for(const run of runs){
        await fresh();
        const rows=b["Discovery intake"]!.slice(1).filter(r=>r[1]===run);
        if(rows.length!==1 || rows[0]![6]!=="COMMITTED") continue;
        const manifest=discoveryRunManifestMap(b["Discovery run manifest"]!).get(run);
        if(!manifest) continue;
        const plan=buildDigestPlanSheetRow({discoveryRunId:run,digestRunId:run,manifest,config,now:new Date(clock()),snapshot:validateBook(b),
          intakeRows:rows.map(r=>({discoveryRunId:run,requestId:String(r[2]),status:String(r[6]),outcome:String(r[7])})),
          ledger:b["Digest ledger"]!.slice(1).map(r=>({digestRunId:String(r[0]),opportunityId:String(r[1]),recipientEmail:String(r[2]),status:String(r[3])}))});
        if(plan.suppressDelivery || !plan.eligibleOpportunityIds.length) continue;
        const plans=b["Digest delivery plan"]!;
        requireProof(!plans.some(r=>r[0]===run),"plan exists");
        const values=digestPlanRowValues(plan);
        await verify();
        requireProof(await batchWrite(sheet,token,[{range:"'Digest delivery plan'!A"+(plans.length+1),values:[values]}]),"plan write");
        plans.push(values);
        requireProof(same(await read(),b),"plan readback");
      }
      return result;
    } finally {
      const released=await authority.release(session,clock());
      requireProof(released.ok,"release unconfirmed; reconcile");
    }
  }catch(e){return fail(e);}
}

export type QueueDiscoveryIntakeResult =
  | { status: "queued" }
  | { status: "duplicate"; queueStatus: string }
  | { status: "unavailable"; reason?: string }
  | { status: "conflict"; reason: string }
  | { status: "blocked"; reason: string }
  | { status: "uncertain"; intakeId: string; reason: string }
  | { status: "quarantined"; intakeId: string };

export type QueueDiscoveryIntakeOptions = {
  env?: unknown;
  allowIsolatedMemoryAuthority?: boolean;
};

export async function queueDiscoveryIntake(
  config: RegistryConfig,
  intakeId: string,
  payloadJson: string,
  meta: { discoveryRunId: string; requestId: string; submittedAt: string; kind: string },
  digest: string,
  options: QueueDiscoveryIntakeOptions = {},
): Promise<QueueDiscoveryIntakeResult> {
  const { transactionalQueueDiscoveryIntake } = await import("./discovery-intake-transaction.server");
  const env = options.env ?? process.env;
  return transactionalQueueDiscoveryIntake(config, env, intakeId, payloadJson, digest, meta, {
    allowIsolatedMemoryAuthority: options.allowIsolatedMemoryAuthority === true,
  });
}
