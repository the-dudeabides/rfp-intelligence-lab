import {it,expect,vi,afterEach} from "vitest";
import {dayET,closeout} from "../lib/daily-closeout";
import {deliver,gmail} from "../lib/daily-mail.server";
import {SYNTHETIC_DIGEST_OPPORTUNITIES} from "../lib/digest-email-html.server";
import {envelope,mailSlot} from "../lib/daily-finalizer.server";
import {createMemoryDigestDeliveryAuthorityStore as memory} from "../lib/digest-delivery-authority.server";
import {PRODUCTION_DIGEST_RECIPIENTS as group,type RegistryConfig} from "../lib/registry-config.server";

const letter={from:"a@example.invalid",to:["a@example.invalid","b@example.invalid"],subject:"Test",html:"<p>test</p>",text:"test"};
const tag="a".repeat(64);
const provider=()=>({send:vi.fn(async()=>"msg1"),confirm:vi.fn(async()=>{})});
const send=(db:ReturnType<typeof memory>,p:ReturnType<typeof provider>,hash=tag)=>deliver(db,p,letter,"run",hash,["one"],()=>true);
afterEach(()=>vi.unstubAllGlobals());
it("pins the Eastern day and independent complete set",()=>{
 expect(dayET(Date.parse("2026-07-01T03:59Z"))).toBe("20260630");
 expect(dayET(Date.parse("2026-12-01T04:59Z"))).toBe("20261130");
 const ids=["a","b"].map(c=>"req-daily-"+c.repeat(32));
 expect(closeout("digest",ids)).toEqual(closeout("digest",[...ids].reverse()));
 expect(()=>closeout("digest",ids.concat(ids))).toThrow();
 expect(()=>closeout("partial",ids)).toThrow();
 expect(()=>closeout("digest",["req-insert-123"])).toThrow();
});
it("isolates alerts and rejects audience drift",()=>{
 const config={origin:"https://example.invalid",digestFromEmail:group[0],allowed:[...group],digestRecipients:[...group]} as RegistryConfig;
 for(const kind of ["partial","blocked","delivery","missing","canary"] as const)
   expect(envelope(config,kind,"test").to).toEqual([group[0]]);
 expect(()=>envelope({...config,digestFromEmail:group[1]},"partial","test")).toThrow();
 expect(()=>envelope({...config,digestRecipients:[group[0]]},"digest","test",{opportunities:[{}]} as never)).toThrow();
});
it("serializes concurrent workers and verifies a duplicate without resending",async()=>{
 const db=memory(),p=provider();
 const results=await Promise.allSettled([send(db,p),send(db,p)]);
 expect(results.filter(r=>r.status==="fulfilled"&&r.value==="sent")).toHaveLength(1);
 await expect(send(db,p)).resolves.toBe("duplicate");
 await expect(send(db,p,"b".repeat(64))).rejects.toThrow();
 expect(p.send).toHaveBeenCalledTimes(1);
 expect(p.confirm.mock.calls.length).toBeGreaterThanOrEqual(2);
});
it.each(["send","confirm"] as const)("quarantines ambiguous %s and blocks replay",async step=>{
 const db=memory(),p=provider();
 p[step].mockRejectedValueOnce(Error());
 await expect(send(db,p)).rejects.toThrow();
 await expect(send(db,p)).rejects.toThrow();
 expect(p.send).toHaveBeenCalledTimes(1);
});
it("blocks pause and uncertain terminal transitions",async()=>{
 const p=provider(),db=memory();
 await expect(send(memory({administrativePause:()=>true}),p)).rejects.toThrow();
 expect(p.send).not.toHaveBeenCalled();
 const transition=db.transition;
 db.transition=x=>x.toStatus==="SENT"?Promise.reject(Error()):transition(x);
 await expect(send(db,p)).rejects.toThrow();
 await expect(send(db,p)).rejects.toThrow();
 expect(p.send).toHaveBeenCalledTimes(1);
});
it("requires matching Sent metadata with the exact envelope",async()=>{
 const config={clientId:"fake",secret:"fake",machineRefreshToken:"sheets"} as RegistryConfig;
 const headers=Object.entries({From:letter.from,To:letter.to.join(", "),Subject:letter.subject,"X-RFP-Closeout":tag}).map(([name,value])=>({name,value}));
 const msg={id:"msg1",labelIds:["SENT"],payload:{headers}};
 const mock=vi.fn(async(url:string)=>Response.json(url.includes("oauth2")?{access_token:"token",scope:["send","metadata"].map(x=>"https://www.googleapis.com/auth/gmail."+x).join(" ")}:
 url.endsWith("profile")?{emailAddress:letter.from}:url.endsWith("send")?{id:"msg1"}:msg));
 vi.stubGlobal("fetch",mock);
 await expect(gmail(config,"sheets",letter.from)).rejects.toThrow();
 const p=await gmail(config,"dedicated",letter.from);
 await expect(p.send({...letter,subject:"test\r\nBcc: evil"},tag)).rejects.toThrow();
 const id=await p.send(letter,tag);
 await p.confirm(id,letter,tag);
 await expect(p.confirm(id,letter,"wrong")).rejects.toThrow();
 await expect(p.confirm(id,{...letter,to:[letter.from]},tag)).rejects.toThrow();
 msg.labelIds=[];
 await expect(p.confirm(id,letter,tag)).rejects.toThrow();
 expect(mock.mock.calls.filter(([url])=>url.endsWith("send"))).toHaveLength(1);
});

it("binds a single operator without exposing the other account or opening another send slot",async()=>{
 const config={origin:"https://example.invalid",allowed:[group[0]],digestFromEmail:group[0],digestRecipients:[group[0]]} as RegistryConfig;
 const data={opportunities:SYNTHETIC_DIGEST_OPPORTUNITIES,registry:{qualification:[]}} as unknown as NonNullable<Parameters<typeof envelope>[3]>;
 const one=envelope(config,"personal","test",data);
 expect(one.to).toEqual([group[0]]);
 expect(JSON.stringify(one)).not.toContain(group[1]);
 expect(one.html).toContain("emailAction=explore");
 expect(one.html).toContain('href="https://example.com/synthetic-rfp-cert" style="color:#2dd4bf;">View RFP</a>');
 expect(one.text).toContain("View RFP: https://example.com/synthetic-rfp-cert");
 for(const recipients of [[],[...group],[group[1]],["unknown@example.invalid"]]){
   expect(()=>envelope({...config,digestRecipients:recipients},"personal","test",data)).toThrow();
 }
 const db=memory(),p=provider(),ids=["req-daily-"+"a".repeat(32)],day="20261215";
 const run=(kind:"personal"|"digest")=>deliver(db,p,kind==="personal"?one:{...one,to:[...group]},mailSlot(kind,day),closeout(kind,ids).rowHash,["one"],()=>true);
 await expect(run("personal")).resolves.toBe("sent");
 await expect(run("personal")).resolves.toBe("duplicate");
 await expect(run("digest")).rejects.toThrow();
 expect(p.send).toHaveBeenCalledTimes(1);
});

it("formats healthy zero and incomplete reports without recycled opportunity cards",()=>{
 const config={origin:"https://example.invalid",allowed:[group[0]],digestFromEmail:group[0],digestRecipients:[group[0]]} as RegistryConfig;
 const data={opportunities:[],registry:{qualification:[],opportunities:SYNTHETIC_DIGEST_OPPORTUNITIES}} as unknown as NonNullable<Parameters<typeof envelope>[3]>;
 const zero=envelope(config,"personal","test",data);
 expect(zero.subject).toContain("0 new");
 expect(zero.html).toContain("RFP Intelligence Lab · Daily digest");
 expect(zero.html).toContain("No new eligible opportunities");
 expect(zero.html).not.toContain("Synthetic Certification Issuer");
 expect(zero.html).not.toContain("emailAction=");
 const partial=envelope(config,"partial","test");
 expect(partial.html).toContain("RFP Intelligence Lab · Daily digest");
 expect(partial.html).toContain("Discovery incomplete");
 expect(partial.html).toContain("not a confirmed zero-result search");
 expect(partial.html).not.toContain("emailAction=");
 expect(partial.to).toEqual([group[0]]);
});
