import { VIEW_RFP_LABEL } from "./rfp-link-label";
import { PRODUCTION_DIGEST_RECIPIENTS, jsonResponse, type RegistryConfig } from "./registry-config.server";
import { readRegistrySnapshot } from "./sheets-registry.server";
import { registryIntegrity } from "./registry-integrity";
import { parseRegistry, safeUrl, type Registry, type Opportunity } from "./registry-model";
import { budgetDisplay, displayReviewDeadline } from "./opportunity-review";
import { decisionEmailHtml, decisionEmailText, projectTimeframe } from "./opportunity-decision-controls";
import { escapeHtml } from "./digest-email-html.server";
import { actionLinks, createEmailDecisionTokens, validEmailDecisionTokens, type EmailDecisionTokens } from "./email-decision.server";
import { latestDecisionRun } from "./decision-state";
import { gmail, type Letter } from "./daily-mail.server";
import { createSupabaseDigestDeliveryAuthorityStore, type DigestDeliveryAuthorityStore } from "./digest-delivery-authority.server";
import { writerAuthorityConfigFromEnv } from "./writer-authority.server";

const productionOrigin = "https://rfp-intelligence-lab.vercel.app";
const [josh, darian] = PRODUCTION_DIGEST_RECIPIENTS;
const idPattern = /^RFP-[A-Za-z0-9_-]{1,180}$/;
const validNote = (v: unknown): v is string => typeof v === "string" && v.length <= 1500;
const getEnv = (env: unknown, name: string) => {
  const value = (env as Record<string, unknown> | null)?.[name];
  return typeof value === "string" ? value.trim() : (typeof process!=="undefined" ? process.env[name] || "" : "").trim();
};

// Only the two existing HPH collaborators may share. Each may select their own
// verified address for a delivery test, or the other collaborator for normal use.
// Never treat an arbitrary form value as permission to send outside this audience.
export function shareRecipient(config: RegistryConfig, sender: string, requested?: unknown) {
  const other = sender === josh ? darian : sender === darian ? josh : "";
  if (!other || !config.allowed.includes(sender) || !config.allowed.includes(other)) return null;
  if (requested === undefined) return other;
  if (typeof requested !== "string" || requested.length > 254) return null;
  const recipient = requested.trim().toLowerCase();
  return recipient === sender || recipient === other ? recipient : null;
}
export function sharingAvailable(config: RegistryConfig, env: unknown, sender: string) {
  const authority = writerAuthorityConfigFromEnv(env);
  const mail = getEnv(env, "RFP_MAIL_REFRESH_TOKEN");
  return config.origin === productionOrigin && config.digestFromEmail.toLowerCase() === josh &&
    !!shareRecipient(config, sender) && !!mail && mail !== config.machineRefreshToken &&
    authority.mode === "supabase" && authority.supabaseUrl.replace(/\/$/,"")==="https://knlbupzwcehswsuaffpj.supabase.co" && !!authority.supabaseServiceKey;
}

export function renderShareLetter(config: RegistryConfig, data: Registry, o: Opportunity, sender: string, note: string, requestedRecipient?: string, tokens?:EmailDecisionTokens): Letter {
  const recipient = shareRecipient(config, sender, requestedRecipient);
  if (!recipient) throw Error("Share audience unavailable");
  const name = sender === josh ? "Josh" : "Darian";
  const links=tokens?actionLinks(productionOrigin,tokens):undefined;
  const subject = "RFP Lab | Opportunity shared by " + name + " | " + o.id;
  const link = new URL("/", productionOrigin);
  link.searchParams.set("opportunityId", o.id);
  link.searchParams.set("emailAction", "explore");
  const url = safeUrl(o.url);
  const rows: Array<[string,string]> = [
    ["Organization", o.issuer || "Not recorded"],
    ["Opportunity", o.scope || "Not recorded"],
    ["Deadline", displayReviewDeadline(o.deadline)],
    ["Budget", budgetDisplay(o, data.activity)],
    ["Project timeframe", projectTimeframe(o,data)],
  ];
  const text = ["Helping People Help | RFP Intelligence Lab", decisionEmailText(productionOrigin,o.id,links), ...rows.map(([k,v]) => k + ": " + v),
    ...(note ? ["Personal note from " + name + ":\n" + note] : []),
    "Open opportunity in Lab: " + link.href, ...(url ? [VIEW_RFP_LABEL + ": " + url] : []),
    "Recorded information, not fresh issuer verification. Open Lab and View RFP do not change any decision.",
  ].join("\n\n");
  // Match HPH Design 1.0.0 (src/hph.css): white surface, ink, gold rule,
  // warm canvas and the HPH primary button. Email-safe inline styles are
  // intentional; the public logo has no per-recipient or tracking parameters.
  const logo = productionOrigin + "/brand/hph.png";
  const html = '<div style="font-family:Lato,Helvetica Neue,Arial,sans-serif;max-width:640px;margin:0 auto;color:#141414;background:#ffffff;padding:24px;font-size:14px;line-height:1.5">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;border-bottom:3px solid #ccb00d;background:#ffffff"><tr>' +
    '<td width="100" style="width:100px;padding:4px 12px 14px 0;vertical-align:middle"><img src="'+escapeHtml(logo)+'" width="86" alt="Helping People Help" style="display:block;width:86px;max-width:100%;height:auto;border:0;color:#141414;font-size:12px"></td>' +
    '<td style="padding:4px 0 14px;vertical-align:middle"><p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#575757">Helping People Help | RFP Intelligence Lab</p><h2 style="margin:0;color:#141414;font-size:22px;line-height:1.25;font-weight:900">RFP opportunity shared</h2></td></tr></table>' +
    decisionEmailHtml(productionOrigin,o.id,links) +
    rows.map(([k,v])=>'<p style="margin:10px 0"><strong>'+escapeHtml(k)+':</strong> '+escapeHtml(v)+'</p>').join("") +
    (note ? '<div style="padding:14px;background:#f7f5ee;border:1px solid #d9d6cc;border-left:3px solid #ccb00d;border-radius:4px"><strong>Personal note from '+name+'</strong><p style="white-space:pre-wrap;margin:6px 0 0;overflow-wrap:anywhere">'+escapeHtml(note)+'</p></div>' : "") +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:18px 0;border-collapse:collapse"><tr><td '+(url?'width="50%" style="padding-right:8px"':'width="100%"')+'><a style="background:#141414;color:#ffffff;padding:12px 10px;display:block;border:1px solid #141414;border-radius:4px;font-weight:700;text-align:center;text-decoration:none" href="'+escapeHtml(link.href)+'">Open opportunity in Lab</a></td>' +
    (url ? '<td width="50%"><a style="background:#ffffff;color:#141414;padding:12px 10px;display:block;border:1px solid #141414;border-radius:4px;font-weight:700;text-align:center;text-decoration:none" href="'+escapeHtml(url)+'">'+VIEW_RFP_LABEL+'</a></td>' : "") +
    '</tr></table>' +
    '<p style="font-size:12px;line-height:1.5;color:#575757;margin:18px 0 0;border-top:1px solid #d9d6cc;padding-top:12px">Recorded information, not fresh issuer verification. Open Lab and View RFP do not change any decision.</p></div>';
  return { from:config.digestFromEmail.toLowerCase(), to:[recipient], subject, text, html };
}

type Approval = { purpose: "opportunity-share-v2"; nonce: string; id: string; sender: string; recipient: string; note: string; exp: number; hash: string; tokens?:EmailDecisionTokens; version?:number; decisionRun?:string|null };
type Codec = { seal(value: unknown): Promise<string>; open(value: string): Promise<unknown> };
type Provider = Awaited<ReturnType<typeof gmail>>;
type Session = { email: string; token: string; exp: number };
async function letterHash(letter: Letter) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(letter)));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
}

function validApproval(value: unknown, config: RegistryConfig, sender: string): value is Approval {
  if (!value || typeof value !== "object") return false;
  const a = value as Partial<Approval>;
  return a.purpose === "opportunity-share-v2" && a.sender === sender &&
    typeof a.recipient === "string" && shareRecipient(config, sender, a.recipient) === a.recipient &&
    typeof a.id === "string" && idPattern.test(a.id) &&
    typeof a.nonce === "string" && /^[a-f0-9-]{36}$/i.test(a.nonce) &&
    validNote(a.note) && typeof a.exp === "number" && Number.isFinite(a.exp) &&
    a.exp > Date.now() && a.exp <= Date.now() + 300000 &&
    typeof a.hash === "string" && /^[a-f0-9]{64}$/.test(a.hash) && validEmailDecisionTokens(a.tokens) &&
    typeof a.version==="number"&&Number.isSafeInteger(a.version)&&a.version>0&&(a.decisionRun===null||typeof a.decisionRun==="string"&&a.decisionRun.startsWith("APP-"));
}

// Reuse the existing durable mail-attempt RPCs in a distinct share namespace.
// Never touch the discovery or daily digest plan, registry activity or decision state.
export async function deliverShare(store: DigestDeliveryAuthorityStore, provider: Provider,
    letter: Letter, approval: Approval, current: () => boolean) {
  const slot = "manual-share-" + approval.nonce;
  const attemptId = "attempt-" + slot;
  const tag = approval.hash;
  const recipient=letter.to[0];
  if (!recipient || letter.to.length!==1 || recipient!==approval.recipient) return "uncertain";
  const result = await store.claim({ attemptId, digestRunId:slot, discoveryRunId:tag,
    recipientEmail:recipient, opportunityIds:[approval.id], workerOwner:"share:"+approval.sender, now:Date.now() });
  if (!result.ok) {
    if (result.alreadyDelivered && result.providerMessageId && result.discoveryRunId === tag &&
        result.opportunityIds?.length === 1 && result.opportunityIds[0] === approval.id) {
      await provider.confirm(result.providerMessageId, letter, tag);
      return "sent";
    }
    return "uncertain";
  }
  if (result.replayed || result.status!=="CLAIMED" || !current() || !await store.verify(attemptId,result.fence,Date.now())) return "uncertain";
  const start = await store.transition({attemptId,fence:result.fence,fromStatus:"CLAIMED",toStatus:"SENDING",now:Date.now()});
  if (!start.ok || start.status!=="SENDING") return "uncertain";
  let providerMessageId = "";
  try {
    if (!current()) throw Error("Expired");
    providerMessageId = await provider.send(letter,tag);
    await provider.confirm(providerMessageId,letter,tag);
  } catch {
    await store.transition({attemptId,fence:result.fence,fromStatus:"SENDING",toStatus:"QUARANTINED",
      failureClass:"unverified_share",providerMessageId,now:Date.now()});
    return "uncertain";
  }
  const done = await store.transition({attemptId,fence:result.fence,fromStatus:"SENDING",toStatus:"SENT",providerMessageId,now:Date.now()});
  return done.ok && done.status==="SENT" ? "sent" : "uncertain";
}

export async function shareOpportunity(config: RegistryConfig, env: unknown, session: Session, body: unknown, codec: Codec): Promise<Response> {
  if (!sharingAvailable(config,env,session.email)) return jsonResponse({error:"Sharing unavailable"},403);
  if (!body || typeof body !== "object") return jsonResponse({error:"Invalid share request"},400);
  const input = body as { phase?: unknown; id?: unknown; note?: unknown; recipient?: unknown; approval?: unknown };
  let approval: Approval | undefined;
  let id:string, note:string, recipient:string;
  if (input.phase === "preview") {
    if (typeof input.id!=="string" || !idPattern.test(input.id) || !validNote(input.note)) return jsonResponse({error:"Invalid opportunity or note"},400);
    const selected=shareRecipient(config,session.email,input.recipient);
    if(!selected) return jsonResponse({error:"Enter your own or the other approved HPH email address."},400);
    id=input.id;note=input.note.trim();recipient=selected;
  } else if (input.phase === "send") {
    if (typeof input.approval!=="string" || input.approval.length>12000 || input.recipient!==undefined) return jsonResponse({error:"Approval required. Review the exact recipient in the preview."},400);
    const decoded = await codec.open(input.approval);
    if (!validApproval(decoded,config,session.email)) return jsonResponse({error:"Preview expired or invalid. Open a new preview."},409);
    approval=decoded;id=approval.id;note=approval.note;recipient=approval.recipient;
  } else return jsonResponse({error:"Preview and approval required"},400);

  const snapshot = await readRegistrySnapshot(config,session.token);
  if (!snapshot || registryIntegrity(snapshot).length) return jsonResponse({error:"Registry unavailable or inconsistent. Refresh before sharing."},409);
  const registry = parseRegistry({...snapshot,retrievedAt:new Date().toISOString()});
  const matches = registry.opportunities.filter(o=>o.id===id&&o.version>0);
  const match=matches[0];
  if (matches.length!==1 || !match) return jsonResponse({error:"Opportunity unavailable"},409);
  const decisionRun=latestDecisionRun(registry.activity,match.id);
  if(approval&&(approval.version!==match.version||approval.decisionRun!==decisionRun))return jsonResponse({error:"Opportunity decision changed. Open a new preview."},409);
  const tokens=approval?.tokens??await createEmailDecisionTokens(codec,match,registry.activity,recipient);
  const letter = renderShareLetter(config,registry,match,session.email,note,recipient,tokens);
  const hash = await letterHash(letter);
  if (!approval) {
    const sealed = await codec.seal({purpose:"opportunity-share-v2",nonce:crypto.randomUUID(),id,sender:session.email,recipient,note,
      exp:Math.min(session.exp,Date.now()+300000),hash,tokens,version:match.version,decisionRun} satisfies Approval);
    return jsonResponse({from:letter.from,to:letter.to[0],subject:letter.subject,text:letter.text,approval:sealed});
  }
  if (hash!==approval.hash) return jsonResponse({error:"Opportunity details changed. Refresh the preview before sending."},409);
  if (session.exp<=Date.now() || approval.exp<=Date.now()) return jsonResponse({error:"Preview expired. Open it again."},409);

  // Mailbox grant is independent of the user's Sheets OAuth session and scheduled-digest flags.
  let provider:Provider;
  try { provider=await gmail(config,getEnv(env,"RFP_MAIL_REFRESH_TOKEN"),letter.from); }
  catch { return jsonResponse({error:"Email service unavailable. Nothing was sent."},503); }
  try {
    const store=createSupabaseDigestDeliveryAuthorityStore(writerAuthorityConfigFromEnv(env));
    const result=await deliverShare(store,provider,letter,approval,()=>Date.now()<Math.min(session.exp,approval!.exp));
    if (result==="sent") return jsonResponse({ok:true,to:letter.to[0]});
  } catch { /* Uncertain delivery is never retried automatically. */ }
  return jsonResponse({error:"Delivery could not be confirmed. Do not resend until the mailbox or delivery log is checked.",uncertain:true},502);
}
