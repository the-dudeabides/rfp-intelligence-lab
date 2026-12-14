import { describe, expect, it } from "vitest";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import {
  bearerAuthorized,
  envVarPresence,
  guardMachineBearer,
  machineRuntimeEnvPresence,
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
    expect(machineRuntimeEnvPresence({})).toEqual({
      RFP_COORDINATOR_SECRET: { present: false, source: "none" },
      RFP_DISCOVERY_INTAKE_SECRET: { present: false, source: "none" },
      RFP_REGISTRY_REFRESH_TOKEN: { present: false, source: "none" },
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

  it("returns runtime-auth diagnostic when intake bearer is valid", async () => {
    const res = await recoveryGateway(
      new Request(origin + "/api/coordinator/runtime-auth-diagnostic", {
        headers: auth(intakeSecret),
      }),
      baseEnv,
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as {
      ok: boolean;
      authorizedWith: string;
      machineRuntimeEnv: ReturnType<typeof machineRuntimeEnvPresence>;
    };
    expect(body.ok).toBe(true);
    expect(body.authorizedWith).toBe("intake");
    expect(body.machineRuntimeEnv.RFP_COORDINATOR_SECRET.present).toBe(true);
    expect(body.machineRuntimeEnv.RFP_COORDINATOR_SECRET.source).toBe("binding");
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