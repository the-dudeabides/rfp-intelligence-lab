import {dailyPacket} from "./discovery-handoff";
import {deadlineInstant} from "./deadline";
import { z } from "zod";
import { CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID } from "./acceptance-infrastructure.server";
import { bookRead, decodeIntake, project, receiptValid, requireProof, same, seal, validateBook, type Book } from "./coordinator-book.server";
import { acknowledgeStagingRow, parseStagingPayload } from "./discovery-staging-queue.server";
import { discoveryStagingQueueHeaders } from "./coordination-contract";
import { newIntakeId } from "./discovery-intake";
import { queueDiscoveryIntake, runIngestionCoordinator } from "./ingestion-coordinator.server";
import type { RegistryConfig } from "./registry-config.server";
import { machineAccessToken, readDiscoveryStagingQueue } from "./sheets-registry.server";
import { writerAuthorityConfigFromEnv } from "./writer-authority.server";
import { runWriterSafetyPreflight } from "./writer-safety-preflight.server";

const id=z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
const preview=z.object({mode:z.literal("preview"),requestId:id}).strict();
const commit=z.object({mode:z.literal("commit"),requestId:id,expires:z.number().int(),proof:z.string().regex(/^v1\.[a-f0-9]{64}$/)}).strict();
const input=z.union([preview,commit]);
const manifest=z.object({
  discoveryRunId:id,expectedSubmissionCount:z.literal(1),manifestRequestIds:z.tuple([id]),
  submissionComplete:z.literal(true),zeroEligibleDeclared:z.literal(false),
  submissionCompletedAt:z.string().datetime(),updatedAt:z.string().datetime(),notes:z.string(),
  verifiedAt:z.string().datetime(),deadlineUtc:z.string().datetime().nullable(),deadlineRaw:z.string().min(1),
  issuerVerified:z.boolean(),amendmentsChecked:z.boolean(),inScope:z.literal(true),
  researchOnly:z.literal(true).optional(),distinctSolicitation:z.literal(true).optional()
}).strict();

function source(value:unknown){
  const url=new URL(String(value));
  requireProof(url.protocol==="https:"&&!url.username&&!url.password,"source");
  url.hash="";
  for(const k of [...url.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(k))url.searchParams.delete(k);
  url.searchParams.sort();
  return url.href.replace(/\/$/,"");
}
const normalized=(v:unknown)=>String(v).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g,"");

// One operator-reviewed, unmutated intake reservation. Never grant generic pending replay.
const pendingRecovery={requestId:"req-daily-2dc1b48af704586a2e53be3acedb5aca",rowHash:"c48507a7127ab751f0cbfc9d5359154476caf9c37304294b03fbc03534af90c6"};
type PendingRecovery=typeof pendingRecovery;

export function selectCandidate(rows:unknown[][],b:Book,requestId:string,now:number,recoveryRequest?:string){
  validateBook(b);
  requireProof(same(rows[0],discoveryStagingQueueHeaders),"headers");
  const records=rows.slice(1);
  for(const i of [1,2,3]){
    const keys=records.map(r=>r[i]);
    requireProof(keys.every(k=>id.safeParse(k).success)&&new Set(keys).size===records.length,"stage identity");
  }
  const pending=records.filter(r=>r[11]!=="ACKED");
  requireProof(pending.length===1&&pending[0]![11]==="PENDING","single pending");
  const row=pending[0]!;
  requireProof(row[3]===requestId&&row.length===12&&row[10]===row[5],"stage binding");
  const parsed=parseStagingPayload(row);
  requireProof(parsed.ok&&parsed.command.kind==="insert"&&JSON.stringify(parsed.payload)===row[7],"insert only");
  const {payload,command}=parsed;
  const {opportunity:o,qualification:q,run,evidence}=command.bundle;
  const m=manifest.parse(JSON.parse(String(row[9])));
  const submitted=Date.parse(payload.submittedAt),verified=Date.parse(m.verifiedAt),deadline=m.deadlineUtc===null?null:Date.parse(m.deadlineUtc);
  requireProof(m.discoveryRunId===row[2]&&m.manifestRequestIds[0]===requestId&&run[0]===row[2]&&
    m.submissionCompletedAt===row[5]&&m.updatedAt===row[5]&&verified<=submitted&&submitted<=now&&
    now-verified<=86400000&&m.deadlineRaw===o[4],"stale or incomplete evidence");
  requireProof(m.researchOnly===true?dailyPacket(row,now):m.issuerVerified&&m.amendmentsChecked&&m.distinctSolicitation===undefined&&deadline!==null&&deadline>now+300000,"research or verified evidence");
  requireProof(o[3]==="RFP"&&o[7]==="Research"&&q[2]!=="FAIL"&&q[1]==="LAB-US-01 v0.2"&&
    row[8]===o[9]&&row[8]===evidence[1]&&run[1]===payload.submittedAt.slice(0,10),"profile or source");
  requireProof(o[5]!=="" || /unverified|not stated|unknown|not published|not specified|no (fixed )?ceiling/i.test(String(o[6])),"budget uncertainty");
  const exact=deadlineInstant(m.deadlineRaw);
  requireProof(exact===deadline&&(deadline!==null||m.researchOnly===true),"unresolved or mismatched cutoff");
  const url=source(row[8]);
  requireProof(new URL(url).hostname.includes(".") && !/\.(invalid|localhost|test|example)$/i.test(new URL(url).hostname),"non-public source");
  const distinct=m.researchOnly===true&&m.distinctSolicitation===true&&m.issuerVerified;
  const distinctFrom=(old:unknown[])=>distinct&&normalized(old[1])===normalized(o[1])&&normalized(old[2])!==normalized(o[2]);
  for(const old of b["Opportunities"]!.slice(1)){
    requireProof(normalized(old[0])!==normalized(o[0])&&(normalized(old[1])!==normalized(o[1])||distinctFrom(old)),"issuer review");
    if(typeof old[9]==="string"&&old[9].startsWith("https://"))requireProof(source(old[9])!==url||distinctFrom(old),"source review");
  }
  for(const old of b["Evidence"]!.slice(1)){
    if(typeof old[1]==="string"&&old[1].startsWith("https://")&&source(old[1])===url){
      const prior=b["Opportunities"]!.slice(1).find(x=>x[0]===old[0]);
      requireProof(prior&&distinctFrom(prior),"evidence review");
    }
  }
  const allIntakes=b["Discovery intake"]!.slice(1);
  const receipts=b["Mutation receipts"]!.slice(1);
  const matching=allIntakes.filter(r=>r[2]===requestId||r[1]===row[2]);
  const expectedPending=[newIntakeId(payload.discoveryRunId,requestId),payload.discoveryRunId,requestId,payload.submittedAt,
    "insert",JSON.stringify({command,digest:String(row[4])}),"PENDING","","discovery"];
  const resumePending=recoveryRequest===requestId&&matching.length===1&&
    same(matching[0],expectedPending)&&matching[0]===allIntakes.at(-1)&&!receipts.some(r=>r[1]===requestId);
  const prior=allIntakes.filter(r=>!resumePending||r!==matching[0]);
  requireProof(prior.length===receipts.length&&prior.every(r=>r[6]==="COMMITTED"&&r[1]!==row[2]&&r[2]!==requestId&&
    receipts.some(x=>x[1]===r[2]&&x[3]==="COMMITTED"&&x[2]===decodeIntake(r).digest)),"unresolved intake");
  requireProof(!b["Discovery run manifest"]!.slice(1).some(r=>r[0]===row[2]),"manifest collision");
  const projected=project(b,command);
  requireProof(projected.plan.status==="INSERT"&&projected.data.length===5,"projection");
  return {row,index:rows.indexOf(row)+1,command,payload,projected,researchOnly:m.researchOnly===true,resumePending};
}

export async function productionReader(config:RegistryConfig,env:unknown){
  const deployment=(env as Record<string,unknown> | undefined)?.["VERCEL_ENV"]??process.env["VERCEL_ENV"];
  requireProof(deployment==="production","production runtime required");
  const auth=writerAuthorityConfigFromEnv(env);
  requireProof(config.sheet===CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID&&
    config.discoveryStagingSheet==="1m-oUdUJk_WdWO3G3YzewVD71dirY1VCPZ0nlKe8Gxbg"&&config.origin==="https://rfp-intelligence-lab.vercel.app"&&
    auth.supabaseUrl.replace(/\/$/,"")==="https://knlbupzwcehswsuaffpj.supabase.co"&&auth.supabaseServiceKey&&
    config.coordinatorSecret&&config.coordinatorSecret!==config.intakeSecret&&!config.digestDeliveryEnabled,"production binding");
  const token=await machineAccessToken(config);
  requireProof(token,"machine access");
  const read=()=>bookRead(config.sheet,token);
  const stage=()=>readDiscoveryStagingQueue(config,token);
  return {stage,read,auth,token};
}

// Read-only certification against a historical ACK. Cannot generate a commit proof.
export async function verifyAcknowledgement(config:RegistryConfig,env:unknown,requestId:string){
  requireProof(!config.writeEnabled&&config.writerMode==="paused","paused deployment required");
  const {stage,read,auth}=await productionReader(config,env);
  const rows=await stage(),b=await read();
  validateBook(b);
  requireProof(same(rows[0],discoveryStagingQueueHeaders)&&rows.slice(1).every(r=>r[11]==="ACKED"),"unresolved staging");
  const matches=rows.slice(1).filter(r=>r[3]===requestId);
  const intakes=b["Discovery intake"]!.slice(1).filter(r=>r[2]===requestId);
  const receipts=b["Mutation receipts"]!.slice(1).filter(r=>r[1]===requestId);
  requireProof(matches.length===1&&intakes.length===1&&receipts.length===1,"missing or duplicate history");
  const row=matches[0]!, intake=intakes[0]!, receipt=receipts[0]!;
  requireProof(row[2]===intake[1]&&row[4]===decodeIntake(intake).digest&&intake[6]==="COMMITTED"&&
    receipt[3]==="COMMITTED"&&await receiptValid(auth.supabaseServiceKey,config.sheet,intake,receipt),"invalid receipt");
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(row)));
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}

export async function controlledRun(config:RegistryConfig,env:unknown,raw:unknown,clock=Date.now,authorized:()=>boolean=()=>true,recovery:PendingRecovery=pendingRecovery){
  const request=input.parse(raw);
  const {requestId}=request;
  const {stage,read,auth,token}=await productionReader(config,env);
  const rows=await stage();
  const b=await read();
  const {row,index,command,payload,projected,researchOnly,resumePending}=selectCandidate(rows,b,requestId,clock(),recovery.requestId);
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(row)));
  const rowHash=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
  requireProof(!resumePending||rowHash===recovery.rowHash,"unreviewed pending recovery");
  for(const old of b["Discovery intake"]!.slice(1)){
    if(resumePending&&old[2]===requestId)continue;
    const existing=b["Mutation receipts"]!.slice(1).find(r=>r[1]===old[2]);
    requireProof(existing&&await receiptValid(auth.supabaseServiceKey,config.sheet,old,existing),"invalid prior receipt");
  }
  const expires=request.mode==="preview"?clock()+120000:request.expires;
  const proof=await seal(auth.supabaseServiceKey,config.sheet,"act06e",[requestId,expires,rows,b]);
  const amount=command.bundle.opportunity[5];
  const publishedBudget=typeof amount==="number"&&Number.isFinite(amount)&&amount>0&&
    /^(ceiling|fixed|range)\s/i.test(String(command.bundle.opportunity[6]));
  if(request.mode==="preview")return {ok:true,publishedBudget,researchOnly,dailyEligible:dailyPacket(row,clock())&&
    rows.slice(1).filter(r=>r[11]==="ACKED").length===b["Discovery intake"]!.length-1-(resumePending?1:0)&&
    rows.slice(1).every(r=>r===row||b["Discovery intake"]!.slice(1).some(i=>
      i[1]===r[2]&&i[2]===r[3]&&decodeIntake(i).digest===r[4])),rowHash,mode:"preview",requestId,expires,proof,opportunityId:command.bundle.opportunity[0],readOnly:true};
  requireProof(request.proof===proof&&expires>clock()&&expires<=clock()+120000&&config.writeEnabled&&config.writerMode==="intelligence","approval");
  const pre=await runWriterSafetyPreflight(env,config,{requireOperationalSupabase:true,requireKnownAdministrativePause:true,requireWriteback:true});
  requireProof(pre.ok&&pre.writerAuthorityProductionReady&&pre.administrativePause===false,"pause");
  const fresh=async()=>requireProof(same(await stage(),rows)&&authorized()&&clock()<expires,"stage changed");
  await fresh();
  const digest=String(row[4]),rawPayload=JSON.stringify({command,digest});
  const intakeId=newIntakeId(payload.discoveryRunId,requestId);
  const expected=structuredClone(b);
  if(!resumePending){
    const queued=await queueDiscoveryIntake(config,intakeId,rawPayload,payload,digest,{env});
    requireProof(queued.status==="queued","reconcile intake");
    expected["Discovery intake"]!.push([intakeId,payload.discoveryRunId,requestId,payload.submittedAt,"insert",rawPayload,"PENDING","","discovery"]);
  }
  const result=await runIngestionCoordinator(config,clock,env,{scope:{requestId,digest,expected,fresh}});
  requireProof(!result.blocked&&result.committed===1&&result.processed===1&&result.writerAuthorityProductionReady,"reconcile coordinator");
  const after=await read();
  validateBook(after);
  const intake=after["Discovery intake"]!.at(-1)!,receipt=after["Mutation receipts"]!.at(-1)!;
  requireProof(intake[2]===requestId&&intake[6]==="COMMITTED"&&same(intake.slice(0,6),expected["Discovery intake"]!.at(-1)!.slice(0,6))&&
    await receiptValid(auth.supabaseServiceKey,config.sheet,intake,receipt),"reconcile receipt");
  if(resumePending)projected.next["Discovery intake"]!.splice(-1,1,intake);
  else projected.next["Discovery intake"]!.push(intake);
  projected.next["Mutation receipts"]!.push(receipt);
  requireProof(same(after,projected.next)&&project(after,command).plan.status==="IDENTICAL_NOOP","reconcile projection");
  requireProof((await acknowledgeStagingRow(config,token,rows,index,JSON.stringify(row),"ACKED","",new Date(clock()).toISOString())).ok,"reconcile ack");
  return {ok:true,mode:"commit",requestId,committed:1,fence:result.leaseFence};
}

