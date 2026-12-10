import { z } from "zod";

export const emailLinkSearchSchema = z.object({
  opportunityId: z.string().default("").catch("[invalid]"),
  emailAction: z.string().default("").catch("[invalid]"),
});
export type EmailLinkSearch = z.infer<typeof emailLinkSearchSchema>;
export type EmailIntent = "shortlist" | "decline" | "explore";
export function emailLinkIntent(search: EmailLinkSearch): EmailIntent | null {
  return search.emailAction === "shortlist" ||
    search.emailAction === "decline" ||
    search.emailAction === "explore"
    ? search.emailAction
    : null;
}
export function emailLinkError(search: EmailLinkSearch): string {
  if (!search.opportunityId && !search.emailAction) return "";
  if (!emailLinkIntent(search)) return "Unsupported email action. No decision submitted.";
  if (!/^RFP-[A-Za-z0-9_-]{1,180}$/.test(search.opportunityId))
    return "Invalid opportunity ID. No decision submitted.";
  return "";
}
