import { describe, expect, it, vi, afterEach } from "vitest";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import {
  bearerAuthorized,
  envVarPresence,
  guardMachineBearer,
  infrastructureEnvPresence,
} from "@/lib/registry-config.server";

const origin = "https://rfp-intelligence-lab.lovable.app";
const coordinatorSecret = "coord-secret-123456789012";
const intakeSecret = "intake-secret-1234567890";

const baseEnv: Record<string, string> = {
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "fixture",
  GOOGLE_SPREADSHEET_ID: "fixture",
  GOOGLE_REDIRECT_URI: origin + "/api/auth/google/callback",
  GOOGLE_ALLOWED_EMAILS: "josh@example.com",
  GOOGLE_ADDITIONAL_ALLOWED_EMAILS: "",
  RFP_DISCOVERY_INTAKE_SECRET: intakeSecret,
  RFP_COORDINATOR_SECRET: coordinatorSecret,
  RFP_REGISTRY_REFRESH_TOKEN: "refresh-token",
};

function auth(secret: string) {
  return { authorization: "Bearer " + secret };
}

afterEach(() => vi.unstubAllGlobals());

describe("runtime machine authentication", () => {
  it("trims bearer tokens and bound secrets before comparison", () => {
    const req = new Request(origin + "/api/coordinator/run", {
      headers: { authorization: "Bearer  " + coordinatorSecret + "  " },
    });
    expect(bearerAuthorized(req, "  " + coordinatorSecret + "\n")).toBe(true);
  });

  it("reports env presence without exposing values", () => {
    expect(envVarPresence({ RFP_COORDINATOR_SECRET: "x" }, "RFP_COORDINATOR_SECRET")).toEqual({
      present: true,
      source: "binding",
    });
    expect(infrastructureEnvPresence({})).toMatchObject({
      RFP_COORDINATOR_SECRET: { present: false, source: "none" },
      RFP_SUPABASE_URL: { present: false, source: "none" },
    });
  });

  it("returns 503 when coordinator secret is missing on server", () => {
    const missing = guardMachineBearer(
      new Request(origin + "/api/coordinator/run", { headers: auth(coordinatorSecret) }),
      "",
      "RFP_COORDINATOR_SECRET",
    );
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.response.status).toBe(503);
  });

  it("rejects intake bearer on expanded maintenance diagnostic", async () => {
    const res = await recoveryGateway(
      new Request(origin + "/api/coordinator/runtime-auth-diagnostic", {
        headers: auth(intakeSecret),
      }),
      baseEnv,
    );
    expect(res?.status).toBe(401);
  });

  it("returns coordinator maintenance diagnostic without secret leakage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ ok: true, administrative_pause: true })),
    );
    const res = await recoveryGateway(
      new Request(origin + "/api/coordinator/runtime-auth-diagnostic", {
        headers: auth(coordinatorSecret),
      }),
      {
        ...baseEnv,
        RFP_WRITER_AUTHORITY_MODE: "supabase",
        RFP_SUPABASE_URL: "https://example.supabase.co",
        RFP_SUPABASE_SERVICE_ROLE_KEY: "hidden-service-role",
      },
    );
    expect(res?.status).toBe(200);
    const text = await res?.text();
    expect(text).not.toContain(coordinatorSecret);
    expect(text).not.toContain("hidden-service-role");
    const body = JSON.parse(text || "{}") as { authorizedWith?: string; safety?: { administrativePause?: boolean } };
    expect(body.authorizedWith).toBe("coordinator");
    expect(body.safety?.administrativePause).toBe(true);
  });

  it("init-worksheets returns 503 when coordinator secret is not configured", async () => {
    const res = await recoveryGateway(
      new Request(origin + "/api/coordinator/init-worksheets", {
        method: "POST",
        headers: auth(coordinatorSecret),
      }),
      { ...baseEnv, RFP_COORDINATOR_SECRET: "" },
    );
    expect(res?.status).toBe(503);
    const body = (await res?.json()) as { credential?: string };
    expect(body.credential).toBe("RFP_COORDINATOR_SECRET");
  });
});