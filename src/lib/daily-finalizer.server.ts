import { closeout, dayET, notices, type Kind } from "./daily-closeout";
import { dailyPacket } from "./discovery-handoff";
import { discoveryStagingQueueHeaders } from "./coordination-contract";
import { decodeIntake, project, receiptValid, requireProof, same, validateBook, type Book } from "./coordinator-book.server";
import { productionReader } from "./controlled-run.server";
import { PRODUCTION_DIGEST_RECIPIENTS, type RegistryConfig } from "./registry-config.server";
import { parseRegistry } from "./registry-model";
import { renderDigestEmailHtml, renderDigestStatusHtml } from "./digest-email-html.server";
import { createSupabaseDigestDeliveryAuthorityStore } from "./digest-delivery-authority.server";
import { deliver, gmail, type Letter } from "./daily-mail.server";
import { writerAuthorityConfigFromEnv } from "./writer-authority.server";

export async function batch(rows:unknown[][],book:Book,secret:string,sheet:string,now:number,includeDaily=true){
  const snapshot=validateBook(book);
  const registry=parseRegistry({...snapshot,retrievedAt:new Date(now).toISOString()});
  const stages=rows.slice(1), intake=book["Discovery intake"]!.slice(1), receipts=book["Mutation receipts"]!.slice(1);
  requireProof(same(rows[0],discoveryStagingQueueHeaders)&&stages.length===intake.length&&intake.length===receipts.length&&
    [1,2,3].every(i=>new Set(stages.map(r=>r[i])).size===stages.length),"unmatched records");
  const requests:string[]=[], ids:string[]=[];
  for(const row of stages){
    const id=String(row[3]), item=intake.find(r=>r[2]===id), receipt=receipts.find(r=>r[1]===id);
    requireProof(row[11]==="ACKED"&&!row[13]&&item&&receipt&&item[6]==="COMMITTED"&&item[1]===row[2]&&
      row[4]===receipt[2]&&await receiptValid(secret,sheet,item,receipt),"unresolved history");
    if(!id.startsWith("req-daily-"))continue;
    const parsed=decodeIntake(item), submitted=Date.parse(parsed.submittedAt), ack=Date.parse(String(row[12]));
    requireProof(ack>=submitted&&ack<=now&&submitted<=now&&row[5]===parsed.submittedAt,"clock mismatch");
    if(!includeDaily||dayET(submitted)!==dayET(now))continue;
    requireProof(dailyPacket([...row.slice(0,11),"PENDING"],now)&&parsed.command.kind==="insert"&&
      project(book,parsed.command).plan.status==="IDENTICAL_NOOP","stale or changed insert");
    requests.push(id);
    ids.push(String(parsed.command.bundle.opportunity[0]));
  }
  const opportunities=registry.opportunities.filter(o=>ids.includes(o.id));
  requireProof(opportunities.length===ids.length,"missing opportunity");
  return {registry,opportunities,requests};
}

// The signal pins the audience. The server independently checks configuration.
// Both audiences consume the same daily claim even across a deployment change.
export function mailSlot(kind:Kind,day:string){
  if(kind==="personal"||kind==="digest")return "mail-digest-"+day;
  return (kind==="canary"?"mail-canary-":"mail-alert-")+day;
}
function audience(config:RegistryConfig,kind:"digest"|"personal"){
  const [from]=PRODUCTION_DIGEST_RECIPIENTS;
  const to=kind==="personal"?[from]:[...PRODUCTION_DIGEST_RECIPIENTS];
  requireProof(config.digestFromEmail.toLowerCase()===from&&same([...config.digestRecipients].sort(),[...to].sort())&&
    to.every(x=>config.allowed.includes(x)),"digest audience");
  return to;
}

export function envelope(config:RegistryConfig,kind:Kind,run:string,data?:Awaited<ReturnType<typeof batch>>):Letter{
  const [from]=PRODUCTION_DIGEST_RECIPIENTS;
  requireProof(config.digestFromEmail.toLowerCase()===from&&config.allowed.includes(from),"operator mismatch");
  if(kind!=="digest"&&kind!=="personal"){
    const text=notices[kind];
    if(kind==="canary")return {from,to:[from],subject:"RFP Lab / "+run,text,html:"<p>"+text+"</p>"};
    const headings={partial:"Discovery incomplete",blocked:"Ingestion blocked",delivery:"Delivery uncertain",missing:"Scheduled closeout overdue"};
    const formatted=renderDigestStatusHtml(config,run,"Incomplete or blocked",headings[kind],
      text+" No new-opportunity digest is issued. This is not a confirmed zero-result search.");
    return {from,to:[from],subject:"RFP Lab / "+run+" / "+headings[kind],text:formatted.text,html:formatted.html};
  }
  const to=audience(config,kind);
  requireProof(data&&(kind==="personal"||data.opportunities.length),"empty digest");
  const {html,text}=renderDigestEmailHtml({config,registry:data.registry,opportunities:data.opportunities,
    recipientEmail:from,digestRunId:run,discoveryRunId:"Verified daily inserts"});
  requireProof(new TextEncoder().encode(html).length<95000,"oversize digest");
  return {from,to,subject:"RFP Lab / "+run+" / "+data.opportunities.length+" new",html,text};
}

export async function finalize(config:RegistryConfig,env:unknown,job:{requestId:string;rowHash:string;mode:string},get:(key:string)=>string){
  const now=Date.now(), day=dayET(now);
  const kind=job.requestId.split("-")[1] as Kind;
  requireProof(Object.hasOwn(notices,kind)&&job.requestId==="mail-"+kind+"-"+day,"invalid closeout");
  const preview=job.mode==="preview";
  const isDigest=kind==="digest"||kind==="personal";
  const other=kind==="personal"?"RFP_DAILY_DIGEST_ENABLED":"RFP_PERSONAL_DIGEST_ENABLED";
  const isolated=()=>!isDigest||["","false"].includes(get(other));
  requireProof(isolated(),"conflicting digest modes");
  if(isDigest)audience(config,kind);
  const gate=kind==="personal"?"RFP_PERSONAL_DIGEST_ENABLED":kind==="canary"?"RFP_MAIL_CANARY_DAY":kind==="digest"?"RFP_DAILY_DIGEST_ENABLED":"RFP_DAILY_ALERTS_ENABLED";
  const current=()=>isolated()&&dayET(Date.now())===day&&get(gate)===(kind==="canary"?day:"true");
  requireProof(preview||job.mode==="daily"&&current(),"mail disabled");
  const auth=writerAuthorityConfigFromEnv(env);
  requireProof(auth.supabaseUrl.replace(/\/$/,"")==="https://knlbupzwcehswsuaffpj.supabase.co"&&auth.supabaseServiceKey&&
    config.origin==="https://rfp-intelligence-lab.vercel.app","deployment");
  async function read(){
    const reader=await productionReader(config,env);
    return batch(await reader.stage(),await reader.read(),reader.auth.supabaseServiceKey,config.sheet,Date.now(),isDigest);
  }
  // Alerts carry no opportunity data, but must independently verify historical receipts.
  // The dedicated canary remains isolated from registry processing.
  const checked=kind==="canary"?undefined:await read();
  const data=isDigest?checked:undefined;
  requireProof(closeout(kind,data?.requests??[],now).rowHash===job.rowHash,"closeout mismatch");
  if(kind==="digest"&&data&&!data.requests.length)return "empty";
  const run=mailSlot(kind,day);
  const letter=envelope(config,kind,job.requestId,data);
  if(preview)return "ready";
  const provider=await gmail(config,get("RFP_MAIL_REFRESH_TOKEN"),letter.from);
  if(kind!=="canary"){
    const fresh=await read();
    const freshData=isDigest?fresh:undefined;
    requireProof(closeout(kind,freshData?.requests??[],now).rowHash===job.rowHash&&same(letter,envelope(config,kind,job.requestId,freshData)),"changed before delivery");
  }
  return deliver(createSupabaseDigestDeliveryAuthorityStore(auth),provider,letter,run,job.rowHash,
    data?.opportunities.map(o=>o.id)??[],current);
}
