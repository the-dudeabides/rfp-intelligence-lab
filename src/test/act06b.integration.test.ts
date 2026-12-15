import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPair, SignJWT } from "jose";
import server from "../server";
import { hostingTestEnv } from "./fixtures/hosting-env";

// Replace only remote key retrieval. The Hub and flow signatures are verified by jose.
let publicKey: CryptoKey;
vi.mock("jose", async (original) => ({
  ...await original<typeof import("jose")>(),
  createRemoteJWKSet: () => async () => publicKey,
}));

const origin = "https://rfp-intelligence-lab.vercel.app";
const preview = "https://preview.example.invalid";
function send(path: string, init: RequestInit = {}, host = origin) {
  return server.fetch(new Request(host + path, init), hostingTestEnv({
    RFP_APPLICATION_ORIGIN: host,
    GOOGLE_REDIRECT_URI: host + "/api/auth/google/callback",
    GOOGLE_ADDITIONAL_ALLOWED_EMAILS: "second@example.com",
    RFP_WRITER_MODE: "paused",
    RFP_ENABLE_WRITEBACK: "false",
    RFP_DIGEST_DELIVERY_ENABLED: "false",
    RFP_COORDINATOR_SECRET: "synthetic-coordinator-only-for-tests",
    RFP_DISCOVERY_INTAKE_SECRET: "synthetic-discovery-only-for-tests",
    RFP_REGISTRY_REFRESH_TOKEN: "unused-test-refresh",
  }), {});
}
function cookie(res: Response, name: string) {
  const value = res.headers.getSetCookie().find(x => x.startsWith(name + "="));
  expect(value).toMatch(/HttpOnly/);
  expect(value).toMatch(/Secure/);
  return value!.split(";")[0]!;
}
function target(r: Response) {
  expect(r.status).toBe(303);
  return new URL(r.headers.get("location")!, origin);
}
beforeEach(() => {
  vi.stubEnv("HPH_AUTH0_CLIENT_SECRET", crypto.randomUUID());
  vi.stubGlobal("fetch", vi.fn(async () => {throw Error("Unexpected external request");}));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("ACT-06B integrated gateway", () => {
  it("isolates Hub callbacks and allows only read-only direct login on preview", async () => {
    for (const path of ["/api/hub/enter","/api/hub/callback"]) {
      const res = await send(path, {}, preview);
      expect(res.status).toBe(403);
      expect(res.headers.has("location")).toBe(false);
    }
    const direct = target(await send("/api/auth/google", {}, preview));
    expect(direct.searchParams.get("redirect_uri")).toBe(preview + "/api/auth/google/callback");
    expect(direct.searchParams.get("scope")).toContain("spreadsheets.readonly");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects invalid Hub state before contacting the issuer", async () => {
    const entry = await send("/api/hub/enter");
    const authorize = target(entry);
    expect(authorize.searchParams.get("redirect_uri")).toBe(origin + "/api/hub/callback");
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
    const res = await send("/api/hub/callback?code=fixture&state=invalid", {
      headers: {cookie:cookie(entry,"__Host-hph-sso")},
    });
    expect(res.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["second@example.com","test@example.com"])("binds the Google grant to the verified Hub identity (%s)", async googleEmail => {
    const entry = await send("/api/hub/enter");
    const authorize = target(entry);
    const args = authorize.searchParams;
    const pair = await generateKeyPair("RS256");
    publicKey = pair.publicKey;
    const token = await new SignJWT({nonce:args.get("nonce"),email:"second@example.com",email_verified:true})
      .setProtectedHeader({alg:"RS256"}).setSubject("google-oauth2|fixture")
      .setIssuer(authorize.origin+"/").setAudience(args.get("client_id")!)
      .setIssuedAt().setExpirationTime("2m").sign(pair.privateKey);
    const provider = vi.fn(async (url: string) => {
      if (url === authorize.origin + "/oauth/token") return Response.json({id_token:token});
      if (url === "https://oauth2.googleapis.com/token") return Response.json({access_token:"fixture",expires_in:3600,scope:"https://www.googleapis.com/auth/spreadsheets.readonly"});
      if (url === "https://openidconnect.googleapis.com/v1/userinfo") return Response.json({email_verified:true,email:googleEmail});
      throw Error("Unexpected provider");
    });
    vi.stubGlobal("fetch",provider);
    const callback = await send("/api/hub/callback?code=fixture&state="+args.get("state"),{
      headers:{cookie:cookie(entry,"__Host-hph-sso")},
    });
    const grant = target(callback);
    expect(grant.searchParams.get("login_hint")).toBe("second@example.com");
    expect(grant.searchParams.get("scope")).toContain("spreadsheets.readonly");
    const google = await send("/api/auth/google/callback?code=fixture&state="+grant.searchParams.get("state"),{
      headers:{cookie:cookie(callback,"__Host-rfp-flow")},
    });
    if (googleEmail === "test@example.com") {
      expect(google.status).toBe(403);
      expect(google.headers.has("set-cookie")).toBe(false);
    } else {
      expect(target(google).pathname).toBe("/");
      const session = cookie(google,"__Host-rfp-session");
      const headers = {cookie:session,origin,"content-type":"application/json"};
      const denied = await send("/api/registry/decision",{method:"POST",headers,body:"{}"});
      expect(denied.status).toBe(403);
      for(const path of ["/api/coordinator/run","/api/discovery/intake","/api/digest/deliver","/api/coordinator/acceptance-certify"]){
        expect((await send(path,{method:"POST",headers,body:"{}"})).status).toBe(401);
      }
    }
    expect(provider).toHaveBeenCalledTimes(3);
  });
});
