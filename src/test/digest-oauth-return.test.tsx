import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { digestReturnTo, digestSignInHref } from "@/lib/email-deep-link";
import { registryGateway } from "@/lib/registry-gateway.server";
import { RfpWorkspace } from "@/components/rfp-workspace";

const origin = "https://rfp-intelligence-lab.lovable.app";
const env = {
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "fixture",
  GOOGLE_SPREADSHEET_ID: "fixture",
  GOOGLE_REDIRECT_URI: origin + "/api/auth/google/callback",
  GOOGLE_ALLOWED_EMAILS: "test@example.com",
  GOOGLE_ADDITIONAL_ALLOWED_EMAILS: "",
  RFP_ENABLE_WRITEBACK: "false",
  RFP_WRITER_MODE: "paused",
};
const target = "/?opportunityId=RFP-DIGEST-01&emailAction=shortlist";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const hostile = [
  "//evil.example/?opportunityId=RFP-X&emailAction=explore",
  "https://evil.example/?opportunityId=RFP-X&emailAction=explore",
  origin + target,
  "/opportunities?opportunityId=RFP-X&emailAction=explore",
  "/other/../?opportunityId=RFP-X&emailAction=explore",
  "/\\evil.example/?opportunityId=RFP-X&emailAction=explore",
  target + "#fragment",
  target + "&extra=1",
  target + "&emailAction=decline",
  target + "&opportunityId=RFP-Y",
  "/?opportunityId=RFP-X&emailAction=pursue",
  "/?opportunityId=RFP-X&emailAction=EXPLORE",
  "/?opportunityId=RFP-X&emailAction=explore%ZZ",
  "/?opportunityId=RFP-%FF&emailAction=explore",
  "/?opportunityId=RFP-X%0A&emailAction=explore",
  "/?opportunityId=RFP-X&emailAction=explore=anything",
  "/?%6fpportunityId=RFP-X&emailAction=explore",
  "/?opportunityId=RFP-X",
  "/?emailAction=explore",
  "/?opportunityId=&emailAction=explore",
  "/?opportunityId=RFP-" + "X".repeat(181) + "&emailAction=explore",
  "/?opportunityId=RFP-X&emailAction=" + "x".repeat(513),
  "/?opportunityId=RFP-X&emailAction=explore&",
  " " + target,
];

async function begin(returnTo: string, extra = "") {
  const start = await registryGateway(
    new Request(origin + "/api/auth/google?" + new URLSearchParams({ returnTo }) + extra),
    env,
  );
  const location = start?.headers.get("location");
  const cookie = start?.headers.get("set-cookie")?.split(";")[0];
  if (!location || !cookie) throw Error("Missing fixture OAuth flow");
  const state = new URL(location).searchParams.get("state");
  if (!state) throw Error("Missing fixture state");
  return { start, location, cookie, state };
}
async function finish(
  flow: Awaited<ReturnType<typeof begin>>,
  email = "test@example.com",
  extra = "",
) {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        access_token: "fixture-token",
        expires_in: 3600,
        scope: "openid email https://www.googleapis.com/auth/spreadsheets.readonly",
      }),
    )
    .mockResolvedValueOnce(Response.json({ email, email_verified: true }));
  vi.stubGlobal("fetch", fetchMock);
  const response = await registryGateway(
    new Request(origin + "/api/auth/google/callback?code=fixture&state=" + flow.state + extra, {
      headers: { cookie: flow.cookie },
    }),
    env,
  );
  return { response, fetchMock };
}

describe("Narrow digest OAuth returns", () => {
  it.each(["shortlist", "decline", "explore"])("allows exact root-relative %s links", (intent) => {
    const expected = "/?opportunityId=RFP-DIGEST-01&emailAction=" + intent;
    expect(digestReturnTo("/?emailAction=" + intent + "&opportunityId=RFP-%44IGEST-01")).toBe(
      expected,
    );
    const href = new URL(
      digestSignInHref({ opportunityId: "RFP-DIGEST-01", emailAction: intent }),
      origin,
    );
    expect(href.pathname).toBe("/api/auth/google");
    expect(href.searchParams.get("returnTo")).toBe(expected);
  });
  it.each(hostile)("rejects invalid target %s", (value) => expect(digestReturnTo(value)).toBe("/"));
  it.each([undefined, null, 1, {}, [target]])("rejects non-string target %s", (value) =>
    expect(digestReturnTo(value)).toBe("/"),
  );
  it("keeps invalid or ordinary sign-in links free of redirect parameters", () => {
    expect(digestSignInHref({ opportunityId: "", emailAction: "" })).toBe("/api/auth/google");
    expect(digestSignInHref({ opportunityId: "RFP-X", emailAction: "pursue" })).toBe(
      "/api/auth/google",
    );
  });
  it.each(["shortlist", "decline", "explore"])(
    "restores sealed %s link only after authorized callback, without decisions",
    async (intent) => {
      const expected = "/?opportunityId=RFP-DIGEST-01&emailAction=" + intent;
      const noFetch = vi.fn();
      vi.stubGlobal("fetch", noFetch);
      const flow = await begin(expected);
      expect(noFetch).not.toHaveBeenCalled();
      expect(flow.cookie).not.toContain("RFP-DIGEST-01");
      expect(new URL(flow.location).searchParams.get("scope")).toBe(
        "openid email https://www.googleapis.com/auth/spreadsheets.readonly",
      );
      const { response, fetchMock } = await finish(
        flow,
        "test@example.com",
        "&" + new URLSearchParams({ returnTo: "//evil.example", emailAction: "decline" }),
      );
      expect(response?.status).toBe(303);
      expect(response?.headers.get("location")).toBe(expected);
      expect(response?.headers.get("set-cookie")).toContain(
        "__Host-rfp-flow=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
      ]);
      expect(
        fetchMock.mock.calls.some(
          (call) =>
            String(call[0]).includes("sheets.googleapis.com") ||
            String(call[0]).includes("/decision"),
        ),
      ).toBe(false);
    },
  );
  it.each(hostile)("falls back on callback for invalid target %s", async (value) => {
    const { response } = await finish(await begin(value));
    expect(response?.headers.get("location")).toBe("/");
  });
  it("rejects duplicate outer returnTo rather than selecting one", async () => {
    const { response } = await finish(
      await begin(target, "&" + new URLSearchParams({ returnTo: target })),
    );
    expect(response?.headers.get("location")).toBe("/");
  });
  it("does not restore or create a session for an unauthorized identity", async () => {
    const { response } = await finish(await begin(target), "other@example.com");
    expect(response?.status).toBe(403);
    expect(response?.headers.get("location")).toBeNull();
    expect(response?.headers.get("set-cookie")).toBeNull();
  });
  it("rejects tampered flow cookies without exchanging tokens", async () => {
    const flow = await begin(target);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await registryGateway(
      new Request(origin + "/api/auth/google/callback?code=fixture&state=" + flow.state, {
        headers: { cookie: flow.cookie + "tampered" },
      }),
      env,
    );
    expect(response?.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects an expired flow without exchanging tokens", async () => {
    const flow = await begin(target);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 600001);
    try {
      const response = await registryGateway(
        new Request(origin + "/api/auth/google/callback?code=fixture&state=" + flow.state, {
          headers: { cookie: flow.cookie },
        }),
        env,
      );
      expect(response?.status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });
  it("keeps normal sign-in returning to root and ignores an unsigned callback target", async () => {
    const start = await registryGateway(new Request(origin + "/api/auth/google"), env);
    const location = start?.headers.get("location");
    const cookie = start?.headers.get("set-cookie")?.split(";")[0];
    const state = location ? new URL(location).searchParams.get("state") : null;
    if (!location || !cookie || !state) throw Error("Missing flow");
    const { response } = await finish(
      { start, location, cookie, state },
      "test@example.com",
      "&" + new URLSearchParams({ returnTo: target }),
    );
    expect(response?.headers.get("location")).toBe("/");
  });
  it.each(["shortlist", "decline", "explore"])(
    "signed-out %s page links back to the validated digest and never writes",
    async (intent) => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
      vi.stubGlobal("fetch", fetchMock);
      render(<RfpWorkspace emailLink={{ opportunityId: "RFP-DIGEST-01", emailAction: intent }} />);
      await screen.findByText("Sign in required");
      const href = screen.getByRole("link", { name: "Sign in with Google" }).getAttribute("href");
      expect(href).toBe(digestSignInHref({ opportunityId: "RFP-DIGEST-01", emailAction: intent }));
      expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
      expect(
        fetchMock.mock.calls.every(
          (call) => call[0] === "/api/registry" && (call[1] as RequestInit).method !== "POST",
        ),
      ).toBe(true);
    },
  );
});
