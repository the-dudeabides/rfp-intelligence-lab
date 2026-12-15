import { ACT04_ORIGIN,ACT04_REGISTRY,ACT04_STAGING } from "./act04-acceptance-coordinator.server";
import { writerAuthorityConfigFromEnv } from "./writer-authority.server";
import type { RegistryConfig } from "./registry-config.server";
import { bookRead, requireProof, same, type Book, decodeIntake, project, validateBook } from "./coordinator-book.server";
import { intakePayloadDigest,parseDiscoveryIntake,newIntakeId } from "./discovery-intake";

export const branch="feat/rfp-activation-01a";
export const checkpoints=["baseline","prepare","commit","repair","replay"] as const;
export type Cert={step:typeof checkpoints[number],kind:"insert"|"revision"};
export function isolated(config:RegistryConfig,env:unknown){
  const get=(name:string)=>(env as Record<string,unknown>)?.[name]??process.env[name];
  return get("VERCEL_ENV")==="preview" && get("VERCEL_GIT_COMMIT_REF")===branch &&
    get("RFP_ACCEPTANCE_MODE")==="true" && ["RFP_ENABLE_WRITEBACK","RFP_DIGEST_DELIVERY_ENABLED","RFP_DIGEST_TEST_GMAIL_LIVE","RFP_DIGEST_TEST_GMAIL_AUTHORIZED","RFP_DISCOVERY_STAGING_DRAIN_ENABLED","RFP_ACT04_ACCEPTANCE_COORDINATOR_ENABLED"].every(k=>get(k)==="false") &&
    !config.writeEnabled && !config.digestDeliveryEnabled && !config.digestTestGmailAuthorized &&
    config.sheet===ACT04_REGISTRY && config.discoveryStagingSheet===ACT04_STAGING && config.origin===ACT04_ORIGIN &&
    writerAuthorityConfigFromEnv(env).supabaseUrl.replace(/\/$/,"")==="https://pcccjzfiidkulktblqmr.supabase.co";
}
export function fixture(kind:Cert["kind"]){
  const first=kind==="insert";
  const id="RFP-ACT05-FICTION-001", url="https://example.invalid/act05", profile="ACT05 fictional";
  const discoveryRunId="RFP-RUN-ACT05-"+kind+"-001",requestId="req-act05-"+kind+"-001";
  const expected=[id,"Fictional Acceptance Trust","Synthetic strategy","RFP","2027-02-01",50000,"fixed synthetic","Research","Fixture only",url,1];
  const opportunity=expected.slice();
  if(!first){opportunity[4]="2027-02-08";opportunity[10]=2;}
  const common={opportunity,evidence:[id,url,discoveryRunId,"Fictional "+kind],activity:[id,first?1:2,"ACT05 "+kind,discoveryRunId],run:[discoveryRunId,"2026-12-15",profile,first?1:0,"Synthetic "+kind]};
  const bundle=first?{...common,qualification:[id,profile,"UNKNOWN",40,60,80,"RESEARCH","Synthetic only"]}:{...common,expected,kind:"amendment",verifiedByResearch:true};
  const parsed=parseDiscoveryIntake({schemaVersion:1,discoveryRunId,requestId,submittedAt:"2026-12-15T05:00:00Z",kind,bundle});
  requireProof(parsed.ok,"fixture contract");
  const digest=intakePayloadDigest(parsed.payload);
  return {...parsed,id:newIntakeId(discoveryRunId,requestId),digest,raw:JSON.stringify({command:parsed.command,digest})};
}
const baseline:Record<string,string>={
  "Opportunities": "d60fd854493e0cf6259c3bb0c3021113f618d0c81a4a7329433d266e3a11746b",
  "Qualification": "be4e538ed456835846969cc3babf1871d38ef944a96f76c0c8c431a49a7a6ddc",
  "Search runs": "d9eabee12c1e22683472eeeeccb9069058850bea551b0907fee64299433f0d7d",
  "Sources": "f8a90f1c8f12e577726eff4a802a476932742e9b6d3bb8c0a76b9b53bba29242",
  "Activity": "30f00d30d4cb31fcf39cd549c2c0d7351ed7e18ea31d4d6838e8fa55038c8f49",
  "Evidence": "99bcde2a8e338b7c8cdf1d6211fb09fdf9ad39854413d1bbce772da7e089693e",
  "Profiles": "5868c0319bf2fa295c5a47bb7c1b1b37e24f7112a6aa9245a83ba6aeebadf1a1",
  "Dashboard": "ea946fbda489bbfcfa0a65e9ba9396877bceff5e1407d5659d2536a40a54c855",
  "Discovery intake": "dfef8b2710b361995cd83bde1ecebaa6329df715ee40f50ed520b157d9f6f9a0",
  "Writer coordination": "4fe14ec1d2a772e336fc20cd12c32a488fd949af341e6f778e83a4fa7761c789",
  "Mutation receipts": "eacb11a6764558247fc3fc835442b1b8c738e1e9198e74a0df8b07f63eb24725",
  "Digest ledger": "17625ea374275ae9780d181176d7a3f47a4c6abc4262d93e3390c1c07d630757",
  "Digest delivery plan": "730cf1fe2a451e27430ef381fe5c435446f1a8e77737640ce5d665a26d5ab068",
  "Discovery run manifest": "c8f48f015ce70c0fdd55f41e0b50099f2656ddc7ea675f70857a7fc704d46902",
  "Digest delivery queue": "f4eb9b24c7c426c496e0126f7a11e3d42dccf35afcc233388c79cec16a53a07c",
  "Discovery staging": "f8f0fe753cd9e6f00d804bdac7c209e818fed879334200296371584824f0dde9"
};
export async function baselineCheck(book:Book,token:string,cert:Cert) {
  validateBook(book);
  const stage=await bookRead(ACT04_STAGING,token,["Discovery staging"]);
  const base=structuredClone(book);
  const counts:Record<string,number>={"Discovery intake":4,"Mutation receipts":2,"Search runs":2,"Opportunities":1,"Qualification":1,"Activity":1,"Evidence":1};
  for(const [n,len] of Object.entries(counts)) base[n]=base[n]!.slice(0,len);
  for(const [name,hash] of Object.entries(baseline)){
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(base[name]??stage[name])));
    requireProof(Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("")===hash,"baseline drift "+name);
  }
  const prior=cert.kind==="revision"?1:0;
  const done=prior+Number(cert.step==="repair"||cert.step==="replay");
  let expected=base;
  if(done) expected=project(base,fixture("insert").command).next;
  if(done===2) expected=project(expected,fixture("revision").command).next;
  for(const name of Object.keys(counts).slice(2)) requireProof(same(book[name],expected[name]),"unexpected fixture data "+name);
  const queued=book["Discovery intake"]!.slice(4);
  const receipts=book["Mutation receipts"]!.slice(2);
  requireProof(queued.length===prior+Number(!["baseline","prepare"].includes(cert.step)) && receipts.length===prior+Number(cert.step==="replay"),"unexpected prior attempts");
  queued.forEach((r,i)=>{
    const f=fixture(i?"revision":"insert");
    requireProof(r[0]===f.id && decodeIntake(r).digest===f.digest && r[5]===f.raw && r[3]===f.payload.submittedAt &&
      r[6]===(i<receipts.length?"COMMITTED":"PROCESSING"),"fixture queue drift");
    if(i<receipts.length) requireProof(receipts[i]![1]===f.payload.requestId && receipts[i]![2]===f.digest,"prior receipt drift");
  });
}
