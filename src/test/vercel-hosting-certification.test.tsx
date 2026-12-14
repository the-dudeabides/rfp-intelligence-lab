import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { registryGateway } from "@/lib/registry-gateway.server";
import { recoveryGateway } from "@/lib/recovery-gateway.server";
import {
  applicationOrigin,
  configuredApplicationOrigin,
  expectedOAuthRedirectUri,
  registryConfig,
} from "@/lib/registry-config.server";
import { renderDigestEmailHtml, SYNTHETIC_DIGEST_OPPORTUNITIES } from "@/lib/digest-email-html.server";
import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";

const previewOrigin = "https://rfp-preview.example.vercel.app";
const coordinatorSecret = "coord-secret-1234567890123456";

describe("INFRA-01H hosting certification", () => {
  it("public homepage route resolves", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/").at(-1)?.routeId).toBe("/");
  });

  it("privacy and terms routes resolve without auth", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/privacy").some((m) => m.routeId === "/privacy")).toBe(true);
    expect(router.matchRoutes("/terms").some((m) => m.routeId === "/terms")).toBe(true);
  });

  it("private registry stays protected without session", async () => {
    const res = await registryGateway(new Request(`${TEST_APPLICATION_ORIGIN}/api/registry`), hostingTestEnv());
    expect(res?.status).toBe(401);
  });

  it("server environment resolves from process bindings", () => {
    const env = hostingTestEnv({ RFP_COORDINATOR_SECRET: coordinatorSecret });
    expect(configuredApplicationOrigin(env)).toBe(TEST_APPLICATION_ORIGIN);
    expect(registryConfig(env)?.coordinatorSecret).toBe(coordinatorSecret);
  });

  it("coordinator bearer authentication required", async () => {
    const res = await recoveryGateway(
      new Request(`${TEST_APPLICATION_ORIGIN}/api/coordinator/runtime-auth-diagnostic`),
      hostingTestEnv({ RFP_COORDINATOR_SECRET: coordinatorSecret }),
    );
    expect(res?.status).toBe(401);
  });

  it("runtime readiness diagnostic with bearer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("rfp_writer_authority_readiness")) {
          return Response.json({ ok: true, administrative_pause: true });
        }
        if (String(url).includes("oauth2.googleapis.com")) {
          return Response.json({ access_token: "machine", expires_in: 3600, scope: "email" });
        }
        if (String(url).includes("sheets.googleapis.com")) {
          return Response.json({ valueRanges: [] });
        }
        return Response.json({});
      }),
    );
    const res = await recoveryGateway(
      new Request(`${TEST_APPLICATION_ORIGIN}/api/coordinator/runtime-auth-diagnostic`, {
        headers: { authorization: `Bearer ${coordinatorSecret}` },
      }),
      hostingTestEnv({
        RFP_COORDINATOR_SECRET: coordinatorSecret,
        RFP_WRITER_AUTHORITY_MODE: "supabase",
        RFP_SUPABASE_URL: "https://example.supabase.co",
        RFP_SUPABASE_SERVICE_ROLE_KEY: "service",
        RFP_WRITER_MODE: "paused",
        RFP_ENABLE_WRITEBACK: "false",
        RFP_REGISTRY_REFRESH_TOKEN: "refresh",
      }),
    );
    expect(res?.status).toBe(200);
    vi.unstubAllGlobals();
  });

  it("origin enforcement rejects cross-origin requests", async () => {
    const res = await registryGateway(
      new Request("https://evil.example/api/registry/decision", {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: "{}",
      }),
      hostingTestEnv({ RFP_ENABLE_WRITEBACK: "true" }),
    );
    expect(res?.status).toBe(403);
  });

  it("OAuth redirect URL generation uses configured redirect URI", async () => {
    const res = await registryGateway(new Request(`${TEST_APPLICATION_ORIGIN}/api/auth/google`), hostingTestEnv());
    expect(res?.status).toBe(303);
    const location = res?.headers.get("location") || "";
    expect(location).toContain("redirect_uri=");
    expect(decodeURIComponent(location)).toContain(`${TEST_APPLICATION_ORIGIN}/api/auth/google/callback`);
  });

  it("session cookie compatibility attributes on OAuth start", async () => {
    const res = await registryGateway(new Request(`${TEST_APPLICATION_ORIGIN}/api/auth/google`), hostingTestEnv());
    const cookies = res?.headers.getSetCookie?.() ?? [];
    const joined = cookies.join(";");
    expect(joined).toMatch(/HttpOnly/i);
    expect(joined).toMatch(/Secure/i);
    expect(joined).toMatch(/SameSite=Lax/i);
  });

  it("digest deep-link generation uses application origin", () => {
    const cfg = registryConfig(hostingTestEnv())!;
    const rendered = renderDigestEmailHtml({
      config: cfg,
      registry: {
        retrievedAt: new Date().toISOString(),
        opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
        qualification: [],
        runs: [],
        sources: [],
        writable: false,
        integrityIssues: [],
        writerMode: "paused",
        evidence: [],
        activity: [],
      },
      opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
      digestRunId: "RFP-DIGEST-TEST",
      discoveryRunId: "RFP-RUN-TEST",
      recipientEmail: "test@example.com",
    });
    expect(rendered.html).toContain(`${applicationOrigin(cfg)}/?opportunityId=`);
  });

  it("synthetic HTML preview via deliver-test preview JSON payload", async () => {
    const res = await recoveryGateway(
      new Request(`${TEST_APPLICATION_ORIGIN}/api/digest/deliver-test/preview`, {
        headers: { authorization: `Bearer ${coordinatorSecret}` },
      }),
      hostingTestEnv({
        RFP_COORDINATOR_SECRET: coordinatorSecret,
        RFP_DIGEST_TEST_RECIPIENT: "test@example.com",
        RFP_WRITER_MODE: "paused",
      }),
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { synthetic?: boolean; html?: string };
    expect(body.synthetic).toBe(true);
    expect(body.html).toContain("SYNTHETIC-CERT");
  });

  it("disabled processing schedules in repository config", () => {
    const vercelJson = readFileSync(join(process.cwd(), "vercel.json"), "utf8");
    expect(vercelJson).not.toContain('"crons"');
  });

  it("UTF-8 JSON response encoding", async () => {
    const res = await registryGateway(new Request(`${TEST_APPLICATION_ORIGIN}/api/registry`), hostingTestEnv());
    expect(res?.headers.get("content-type")).toContain("application/json");
  });

  it("disabled canonical writeback fails closed", async () => {
    const cfg = registryConfig(hostingTestEnv({ RFP_ENABLE_WRITEBACK: "false" }));
    expect(cfg?.writeEnabled).toBe(false);
  });

  it("disabled Gmail delivery by default", () => {
    const cfg = registryConfig(hostingTestEnv({ RFP_DIGEST_DELIVERY_ENABLED: "false" }));
    expect(cfg?.digestDeliveryEnabled).toBe(false);
  });

  it("administrative pause probe surfaces in diagnostic", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).includes("readiness")) return Response.json({ ok: true, administrative_pause: true });
      return Response.json({});
    }));
    const res = await recoveryGateway(
      new Request(`${TEST_APPLICATION_ORIGIN}/api/coordinator/runtime-auth-diagnostic`, {
        headers: { authorization: `Bearer ${coordinatorSecret}` },
      }),
      hostingTestEnv({
        RFP_COORDINATOR_SECRET: coordinatorSecret,
        RFP_WRITER_AUTHORITY_MODE: "supabase",
        RFP_SUPABASE_URL: "https://example.supabase.co",
        RFP_SUPABASE_SERVICE_ROLE_KEY: "service",
      }),
    );
    const body = (await res?.json()) as { safety?: { administrativePause?: boolean } };
    expect(body.safety?.administrativePause).toBe(true);
    vi.unstubAllGlobals();
  });

  it("missing credentials fail closed", () => {
    expect(registryConfig({})).toBeNull();
    expect(configuredApplicationOrigin({ GOOGLE_CLIENT_ID: "x" })).toBeNull();
  });

  it("preview and production environment isolation via origin binding", () => {
    const previewEnv = hostingTestEnv({
      RFP_APPLICATION_ORIGIN: previewOrigin,
      GOOGLE_REDIRECT_URI: `${previewOrigin}/api/auth/google/callback`,
    });
    expect(expectedOAuthRedirectUri(previewEnv)).toBe(`${previewOrigin}/api/auth/google/callback`);
    expect(registryConfig(previewEnv)?.origin).toBe(previewOrigin);
    const mismatched = hostingTestEnv({
      RFP_APPLICATION_ORIGIN: previewOrigin,
      GOOGLE_REDIRECT_URI: `${TEST_APPLICATION_ORIGIN}/api/auth/google/callback`,
    });
    expect(registryConfig(mismatched)).toBeNull();
  });

  it("public homepage copy renders without registry data", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Sign in required" }), { status: 401 })),
    );
    render(<RfpWorkspace />);
    expect(screen.getByText(/decision support for consulting opportunities/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /privacy policy/i }).getAttribute("href")).toBe("/privacy");
    vi.unstubAllGlobals();
  });

  it("no OAuth secrets in client build assets when dist exists", () => {
    const clientDir = join(process.cwd(), ".vercel", "output", "static", "assets");
    if (!existsSync(clientDir)) {
      expect(existsSync(join(process.cwd(), "vite.config.ts"))).toBe(true);
      return;
    }
    const secretNeedles = ["GOOGLE_CLIENT_SECRET", "RFP_COORDINATOR_SECRET", "RFP_SUPABASE_SERVICE_ROLE_KEY"];
    for (const file of readdirSync(clientDir).filter((f) => f.endsWith(".js"))) {
      const text = readFileSync(join(clientDir, file), "utf8");
      for (const needle of secretNeedles) {
        expect(text).not.toContain(needle);
      }
    }
  });
});