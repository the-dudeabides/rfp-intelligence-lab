import { applicationOrigin, type RegistryConfig } from "./registry-config.server";
import type { Opportunity, Registry } from "./registry-model";
import { escapeHtml, hphEmailCard, hphEmailFrame, hphLabNav, hphLabNavText, registeredEmailCard } from "./hph-email";
export { escapeHtml } from "./hph-email";

export type DigestEmailRenderInput = {
  config: RegistryConfig;
  registry: Registry;
  opportunities: Opportunity[];
  digestRunId: string;
  discoveryRunId: string;
  recipientEmail: string;
};

export function renderDigestEmailHtml(input: DigestEmailRenderInput): { subject: string; html: string; text: string } {
 const {config,registry,opportunities,digestRunId}=input;
 const count=opportunities.length;
 if(count===0)return renderDigestStatusHtml(config,digestRunId,"Complete","No new eligible opportunities",
    "The completed discovery run found no new opportunities eligible for ingestion. Existing registry opportunities are not repeated.");
 const origin=applicationOrigin(config);
 const subject=count===1?`RFP digest · ${opportunities[0]?.issuer??"New opportunity"}`:`RFP digest · ${count} opportunities`;
 const cards=opportunities.map(o=>registeredEmailCard(origin,registry,o));
 const heading="RFP Intelligence Lab · Daily digest";
 const summary=count+" registered "+(count===1?"opportunity":"opportunities");
 return {subject,html:hphEmailFrame(origin,heading,"",hphEmailCard("<p>"+escapeHtml(summary)+"</p>"+hphLabNav(origin,null))+cards.map(c=>c.html).join("")),
  text:["Helping People Help | RFP Intelligence Lab",heading,summary,hphLabNavText(origin,null),...cards.map(c=>c.text)].join("\n\n")};
}

export function renderDigestStatusHtml(config:RegistryConfig,_run:string,_status:string,heading:string,message:string){
 const origin=applicationOrigin(config);
 const card=hphEmailCard('<h2 style="font-size:20px;margin:0 0 8px">'+escapeHtml(heading)+'</h2><p style="margin:0 0 8px">'+escapeHtml(message)+'</p>'+hphLabNav(origin,null));
 return {subject:"RFP digest · "+heading,html:hphEmailFrame(origin,"RFP Intelligence Lab · Daily digest","",card),
  text:"Helping People Help | RFP Intelligence Lab\nRFP Intelligence Lab · Daily digest\n"+heading+"\n"+message+"\n"+hphLabNavText(origin,null)};
}

export const SYNTHETIC_DIGEST_OPPORTUNITIES: Opportunity[] = [
  {
    id: "RFP-SYNTHETIC-CERT-01",
    issuer: "Synthetic Certification Issuer",
    scope: "Isolated digest transport acceptance (no canonical registry writes).",
    type: "RFP",
    deadline: "2099-01-15 17:00 ET",
    budget: null,
    basis: "unknown",
    state: "Research",
    notes: "Synthetic opportunity for engineering certification only.",
    url: "https://example.com/synthetic-rfp-cert",
    version: 1,
  },
];