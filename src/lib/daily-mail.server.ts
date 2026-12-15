import { base64UrlUtf8, rfc822Message } from "./digest-delivery-transport.server";
import type { RegistryConfig } from "./registry-config.server";
import type { DigestDeliveryAuthorityStore } from "./digest-delivery-authority.server";
import { requireProof, same } from "./coordinator-book.server";

export type Letter={from:string;to:string[];subject:string;html:string;text:string};
type Provider={send:(letter:Letter,tag:string)=>Promise<string>; confirm:(id:string,letter:Letter,tag:string)=>Promise<void>};

// Dedicated grant. Never send using the Sheets refresh token.
export async function gmail(config:RegistryConfig,refresh:string,from:string):Promise<Provider>{
  requireProof(refresh&&refresh!==config.machineRefreshToken,"mail credential");
  const response=await fetch("https://oauth2.googleapis.com/token",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({client_id:config.clientId,client_secret:config.secret,refresh_token:refresh,grant_type:"refresh_token"})
  });
  requireProof(response.ok,"mail oauth");
  const {access_token,scope}=await response.json() as {access_token:string;scope:string};
  const scopes=scope.split(" ");
  requireProof(access_token&&["send","metadata"].every(s=>scopes.includes("https://www.googleapis.com/auth/gmail."+s)),"mail scopes");
  async function call<T>(path:string,body?:string):Promise<T>{
    const r=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/"+path,{
      method:body?"POST":"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),
      headers:{Authorization:"Bearer "+access_token,"Content-Type":"application/json"},...(body?{body}:{})
    });
    requireProof(r.ok,"mail provider");
    return await r.json() as T;
  }
  const profile=await call<{emailAddress:string}>("profile");
  requireProof(profile.emailAddress.toLowerCase()===from,"mailbox mismatch");
  return {
    async send(letter,tag){
      requireProof(letter.from===from&&/^[a-f0-9]{64}$/.test(tag)&&
        [from,...letter.to,letter.subject].every(s=>!/[^ -~]/.test(s)),"mail headers");
      const raw=base64UrlUtf8("X-RFP-Closeout: "+tag+"\r\n"+rfc822Message({...letter,to:letter.to.join(", ")}));
      const result=await call<{id:string}>("messages/send",JSON.stringify({raw}));
      requireProof(typeof result.id==="string"&&/^[a-zA-Z0-9_-]+$/.test(result.id),"missing provider id");
      return result.id;
    },
    async confirm(id,letter,tag){
      requireProof(/^[a-zA-Z0-9_-]+$/.test(id),"message id");
      const m=await call<{id:string;labelIds:string[];payload:{headers:{name:string;value:string}[]}}>(
        "messages/"+id+"?format=metadata&metadataHeaders=To&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=X-RFP-Closeout&metadataHeaders=Cc&metadataHeaders=Bcc");
      const values=(key:string)=>m.payload.headers.filter(h=>h.name.toLowerCase()===key).map(h=>h.value);
      requireProof(m.id===id&&m.labelIds.includes("SENT")&&same(values("x-rfp-closeout"),[tag])&&
        same(values("subject"),[letter.subject])&&same(values("from"),[letter.from])&&
        !values("cc").length&&!values("bcc").length&&
        same(values("to").flatMap(x=>x.split(",").map(y=>y.trim().toLowerCase())).sort(),[...letter.to].sort()),"Sent mismatch");
    }
  };
}

// One envelope per day and class. The fixed operator is the group claim owner.
export async function deliver(store:DigestDeliveryAuthorityStore,provider:Provider,letter:Letter,
  digestRunId:string,tag:string,opportunityIds:string[],current:()=>boolean){
  // A permanent primary key also closes the race between the active and SENT indexes.
  const attemptId="attempt-"+digestRunId;
  const claim=await store.claim({attemptId,digestRunId,discoveryRunId:tag,recipientEmail:letter.from,
    opportunityIds,workerOwner:"closeout-"+crypto.randomUUID(),now:Date.now()});
  if(!claim.ok){
    requireProof(claim.alreadyDelivered&&claim.providerMessageId&&claim.discoveryRunId===tag&&
      same(claim.opportunityIds,opportunityIds),"conflict");
    await provider.confirm(claim.providerMessageId,letter,tag);
    return "duplicate";
  }
  const {fence}=claim;
  requireProof(!claim.replayed&&claim.status==="CLAIMED"&&Number.isSafeInteger(fence)&&fence>0&&current()&&
    await store.verify(attemptId,fence,Date.now()),"ownership");
  const start=await store.transition({attemptId,fence,fromStatus:"CLAIMED",toStatus:"SENDING",now:Date.now()});
  requireProof(start.ok&&start.status==="SENDING","send blocked");
  let providerMessageId="";
  try{
    requireProof(current(),"expired");
    providerMessageId=await provider.send(letter,tag);
    await provider.confirm(providerMessageId,letter,tag);
  }catch{
    await store.transition({attemptId,fence,fromStatus:"SENDING",toStatus:"QUARANTINED",
      failureClass:"unverified",providerMessageId,now:Date.now()});
    throw Error("Reconcile delivery");
  }
  const done=await store.transition({attemptId,fence,fromStatus:"SENDING",toStatus:"SENT",providerMessageId,now:Date.now()});
  requireProof(done.ok&&done.status==="SENT","reconcile terminal state");
  return "sent";
}
