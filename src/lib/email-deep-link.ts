import { z } from "zod";

export const emailLinkSearchSchema = z.object({
  opportunityId: z.string().default("").catch("[invalid]"),
  emailAction: z.string().default("").catch("[invalid]"),
});
export type EmailLinkSearch = z.infer<typeof emailLinkSearchSchema>;
export const recordedEmailActions={"recorded-pursue":"Pursue","recorded-decline":"Decline","recorded-archive":"Archive"} as const;
export type EmailIntent = "shortlist" | "decline" | "explore" | "pursue" | "archive" | keyof typeof recordedEmailActions;
export function emailLinkIntent(search: EmailLinkSearch): EmailIntent | null {
  return search.emailAction === "shortlist" ||
    search.emailAction === "decline" ||
    search.emailAction === "explore" ||
    search.emailAction === "pursue" ||
    search.emailAction === "archive" || search.emailAction === "recorded-pursue" || search.emailAction === "recorded-decline" || search.emailAction === "recorded-archive"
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

// Only a root-relative digest URL is eligible for OAuth return; never resolve a URL against a base.
export function digestReturnTo(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    !value.startsWith("/?") ||
    /[\\#\s]/.test(value)
  )
    return "/";
  const query = value.slice(2);
  if (/%(?![0-9a-f]{2})/i.test(query)) return "/";
  const entries = query.split("&");
  if (
    entries.length !== 2 ||
    entries.some((entry) => !/^(opportunityId|emailAction)=[^=]+$/.test(entry))
  )
    return "/";
  const params = new URLSearchParams(query);
  if (params.getAll("opportunityId").length !== 1 || params.getAll("emailAction").length !== 1)
    return "/";
  const search = {
    opportunityId: params.get("opportunityId") ?? "",
    emailAction: params.get("emailAction") ?? "",
  };
  if (!emailLinkIntent(search) || emailLinkError(search)) return "/";
  return "/?" + new URLSearchParams(search).toString();
}

export function digestSignInHref(search: EmailLinkSearch): string {
  if (!emailLinkIntent(search) || emailLinkError(search)) return "/api/auth/google";
  const returnTo = digestReturnTo("/?" + new URLSearchParams(search).toString());
  return returnTo === "/"
    ? "/api/auth/google"
    : "/api/auth/google?" + new URLSearchParams({ returnTo }).toString();
}
