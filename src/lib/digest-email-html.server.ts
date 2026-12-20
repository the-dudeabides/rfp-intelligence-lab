import { applicationOrigin, type RegistryConfig } from "./registry-config.server";
import type { Opportunity, Registry } from "./registry-model";
import { qualificationRank, safeUrl } from "./registry-model";

const appOrigin = (config: RegistryConfig) => applicationOrigin(config);

function money(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "Budget unknown";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

function dashboardLink(config: RegistryConfig, opportunityId: string, emailAction: "shortlist" | "decline" | "explore"): string {
  const params = new URLSearchParams({ opportunityId, emailAction });
  return `${appOrigin(config)}/?${params.toString()}`;
}

function qualificationSummary(data: Registry, opportunityId: string): string {
  const rank = qualificationRank(data, opportunityId);
  if (!rank) return "Qualification: not recorded";
  return `Qualification: ${rank.gate} · ${rank.tier} · coverage ${rank.coverage}% · range ${rank.lower}–${rank.upper}`;
}

function budgetLine(o: Opportunity): string {
  const published = money(o.budget);
  const basis = o.basis?.trim() || "unknown";
  const verified = /^ceiling\s/i.test(basis) || /^range\s/i.test(basis) ? "issuer basis recorded" : "budget basis not issuer-verified";
  return `${published} (${verified}; basis: ${basis})`;
}

export type DigestEmailRenderInput = {
  config: RegistryConfig;
  registry: Registry;
  opportunities: Opportunity[];
  digestRunId: string;
  discoveryRunId: string;
  recipientEmail: string;
};

export function renderDigestEmailHtml(input: DigestEmailRenderInput): { subject: string; html: string; text: string } {
  const { config, registry, opportunities, digestRunId, discoveryRunId } = input;
  const count = opportunities.length;
  if(count===0)return renderDigestStatusHtml(config,digestRunId,"Complete","No new eligible opportunities",
    "The completed discovery run found no new opportunities eligible for ingestion. Existing registry opportunities are not repeated.");
  const subject = count === 1 ? `RFP digest · ${opportunities[0]?.issuer ?? "New opportunity"}` : `RFP digest · ${count} opportunities`;
  const cards = opportunities
    .map((o) => {
      const official = safeUrl(o.url);
      const qualify = qualificationSummary(registry, o.id);
      return `<section style="margin:0 0 24px;padding:16px;border:1px solid #1e293b;border-radius:12px;background:#0f172a;color:#e2e8f0;font-family:Segoe UI,system-ui,sans-serif;">
  <h2 style="margin:0 0 8px;font-size:18px;color:#f8fafc;">${escapeHtml(o.issuer)}</h2>
  <p style="margin:0 0 6px;font-size:13px;color:#94a3b8;">${escapeHtml(o.id)} · ${escapeHtml(o.type)}</p>
  <p style="margin:0 0 10px;font-size:14px;line-height:1.45;">${escapeHtml(o.scope)}</p>
  <p style="margin:0 0 6px;font-size:13px;"><strong>Deadline:</strong> ${escapeHtml(o.deadline || "Unknown")}</p>
  <p style="margin:0 0 6px;font-size:13px;"><strong>Budget:</strong> ${escapeHtml(budgetLine(o))}</p>
  <p style="margin:0 0 12px;font-size:13px;">${escapeHtml(qualify)}</p>
  ${official ? `<p style="margin:0 0 12px;font-size:13px;"><a href="${escapeAttr(official)}" style="color:#2dd4bf;">Official RFP link</a></p>` : ""}
  <p style="margin:0 0 14px;font-size:13px;"><a href="${escapeAttr(dashboardLink(config, o.id, "explore"))}" style="color:#38bdf8;">Open in dashboard</a></p>
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0;"><tr>
    <td style="padding-right:8px;"><a href="${escapeAttr(dashboardLink(config, o.id, "shortlist"))}" style="display:inline-block;padding:8px 14px;background:#0d9488;color:#fff;text-decoration:none;border-radius:8px;font-size:13px;">Interested</a></td>
    <td style="padding-right:8px;"><a href="${escapeAttr(dashboardLink(config, o.id, "decline"))}" style="display:inline-block;padding:8px 14px;background:#475569;color:#fff;text-decoration:none;border-radius:8px;font-size:13px;">Don't Pursue</a></td>
    <td><a href="${escapeAttr(dashboardLink(config, o.id, "explore"))}" style="display:inline-block;padding:8px 14px;background:#1d4ed8;color:#fff;text-decoration:none;border-radius:8px;font-size:13px;">Explore</a></td>
  </tr></table>
  <p style="margin:12px 0 0;font-size:11px;color:#64748b;">Email actions open the dashboard; sign in and confirm to submit a decision.</p>
</section>`;
    })
    .join("\n");

  const html = digestFrame(digestRunId,discoveryRunId,cards);

  const text = opportunities
    .map(
      (o) =>
        `${o.issuer} (${o.id})\n${o.scope}\nDeadline: ${o.deadline || "Unknown"}\n${budgetLine(o)}\n${qualificationSummary(registry, o.id)}\nDashboard: ${dashboardLink(config, o.id, "explore")}\n`,
    )
    .join("\n---\n");

  return { subject, html, text };
}

function digestFrame(digestRunId:string,discoveryRunId:string,cards:string):string {
  return `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#020617;">
<header style="max-width:640px;margin:0 auto 16px;font-family:Segoe UI,system-ui,sans-serif;color:#e2e8f0;">
  <h1 style="margin:0;font-size:20px;">RFP Intelligence Lab · Daily digest</h1>
  <p style="margin:8px 0 0;font-size:13px;color:#94a3b8;">Run ${escapeHtml(digestRunId)} · Discovery ${escapeHtml(discoveryRunId)}</p>
</header>
<main style="max-width:640px;margin:0 auto;">${cards}</main>
</body></html>`;
}

export function renderDigestStatusHtml(config:RegistryConfig,run:string,status:string,heading:string,message:string){
  const card=`<section style="margin:0 0 24px;padding:16px;border:1px solid #1e293b;border-radius:12px;background:#0f172a;color:#e2e8f0;font-family:Segoe UI,system-ui,sans-serif;">
  <h2 style="margin:0 0 8px;font-size:18px;color:#f8fafc;">${escapeHtml(heading)}</h2>
  <p style="margin:0 0 14px;font-size:14px;line-height:1.45;">${escapeHtml(message)}</p>
  <p style="margin:0;font-size:13px;"><a href="${escapeAttr(appOrigin(config))}" style="color:#38bdf8;">Open dashboard</a></p>
</section>`;
  return {subject:"RFP digest · "+heading,html:digestFrame(run,status,card),
    text:heading+"\n"+message+"\nDashboard: "+appOrigin(config)};
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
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