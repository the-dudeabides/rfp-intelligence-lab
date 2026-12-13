import {
  bearerAuthorized,
  guardOrigin,
  jsonResponse,
  registryConfig,
} from "./registry-config.server";
import {
  intakePayloadDigest,
  newIntakeId,
  parseDiscoveryIntake,
} from "./discovery-intake";
import {
  lookupMutationReceipt,
  queueDiscoveryIntake,
  runIngestionCoordinator,
} from "./ingestion-coordinator.server";
import { runDigestDeliveryCoordinator } from "./digest-delivery-coordinator.server";
import { initializeAuxiliaryWorksheets } from "./worksheet-init.server";
import { writerAuthorityProductionReady } from "./writer-authority.server";
import { classifyIngestionForDigest, planDigestDelivery } from "./digest-eligibility";
import { parseRegistry } from "./registry-model";
import {
  machineAccessToken,
  readDigestLedger,
  readRegistrySnapshot,
} from "./sheets-registry.server";

export async function recoveryGateway(req: Request, env: unknown): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname;
  const routes = [
    "/api/discovery/intake",
    "/api/coordinator/run",
    "/api/coordinator/init-worksheets",
    "/api/mutation/receipt",
    "/api/digest/plan",
    "/api/digest/deliver",
  ];
  if (!routes.includes(path)) return null;

  const config = registryConfig(env);
  if (!config) return jsonResponse({ error: "Registry configuration incomplete" }, 503);
  if (!guardOrigin(req, config)) return jsonResponse({ error: "Use the configured application origin" }, 403);

  try {
    if (path === "/api/discovery/intake" && req.method === "POST") {
      if (!bearerAuthorized(req, config.intakeSecret)) return jsonResponse({ error: "Unauthorized" }, 401);
      if (!req.headers.get("content-type")?.startsWith("application/json")) return jsonResponse({ error: "JSON required" }, 415);
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
      }
      const parsed = parseDiscoveryIntake(body);
      if (!parsed.ok) return jsonResponse({ error: parsed.reason }, 400);
      const intakeId = newIntakeId(parsed.payload.discoveryRunId, parsed.payload.requestId);
      const payloadJson = JSON.stringify({
        command: parsed.command,
        digest: intakePayloadDigest(parsed.payload),
      });
      const queued = await queueDiscoveryIntake(config, intakeId, payloadJson, {
        discoveryRunId: parsed.payload.discoveryRunId,
        requestId: parsed.payload.requestId,
        submittedAt: parsed.payload.submittedAt,
        kind: parsed.payload.kind,
      });
      if (!queued) return jsonResponse({ error: "Intake persistence unavailable" }, 503);
      return jsonResponse({
        ok: true,
        intakeId,
        discoveryRunId: parsed.payload.discoveryRunId,
        requestId: parsed.payload.requestId,
        status: "QUEUED",
        sheetsOutcomeColumns: "Discovery intake → Status, Outcome, Processed at",
        sheetsDigestPlan: "Digest delivery plan → Suppress delivery, Recipient delivery JSON",
        receiptLookup: `/api/mutation/receipt?principal=coordinator&requestId=${encodeURIComponent(parsed.payload.requestId)}`,
      });
    }

    if (path === "/api/coordinator/run" && req.method === "POST") {
      if (!bearerAuthorized(req, config.coordinatorSecret)) return jsonResponse({ error: "Unauthorized" }, 401);
      const outcome = await runIngestionCoordinator(config, undefined, env);
      return jsonResponse({
        ok: !outcome.blocked,
        productionWriterAuthority: outcome.writerAuthorityProductionReady,
        ...outcome,
      });
    }

    if (path === "/api/coordinator/init-worksheets" && req.method === "POST") {
      if (!bearerAuthorized(req, config.coordinatorSecret)) return jsonResponse({ error: "Unauthorized" }, 401);
      const results = await initializeAuxiliaryWorksheets(config);
      return jsonResponse({
        ok: results.every((r) => r.ok || r.action === "verified"),
        writerAuthorityProductionReady: await writerAuthorityProductionReady(env),
        results,
      });
    }

    if (path === "/api/digest/deliver" && req.method === "POST") {
      if (!bearerAuthorized(req, config.coordinatorSecret)) return jsonResponse({ error: "Unauthorized" }, 401);
      const outcome = await runDigestDeliveryCoordinator(config);
      return jsonResponse({ ok: !outcome.blocked, ...outcome });
    }

    if (path === "/api/mutation/receipt" && req.method === "GET") {
      const principal = url.searchParams.get("principal") || "coordinator";
      const requestId = url.searchParams.get("requestId") || "";
      if (!/^[-a-zA-Z0-9_]{8,128}$/.test(requestId)) return jsonResponse({ error: "Invalid request ID" }, 400);
      const secret = config.coordinatorSecret || config.intakeSecret;
      if (!bearerAuthorized(req, secret)) return jsonResponse({ error: "Unauthorized" }, 401);
      const receipt = await lookupMutationReceipt(config, principal, requestId);
      if (!receipt) return jsonResponse({ error: "Receipt not found" }, 404);
      return jsonResponse({ principal, requestId, ...receipt });
    }

    if (path === "/api/digest/plan" && req.method === "GET") {
      const digestRunId = url.searchParams.get("digestRunId") || "";
      if (!/^[-a-zA-Z0-9_]{8,128}$/.test(digestRunId)) return jsonResponse({ error: "Invalid digest run ID" }, 400);
      const secret = config.coordinatorSecret || config.intakeSecret;
      if (!bearerAuthorized(req, secret)) return jsonResponse({ error: "Unauthorized" }, 401);
      const ingestionState = (url.searchParams.get("ingestionState") || "success") as
        | "success"
        | "zero_eligible"
        | "blocked"
        | "failed"
        | "partial_discovery";
      const token = await machineAccessToken(config);
      if (!token) return jsonResponse({ error: "Registry read unavailable" }, 503);
      const snapshot = await readRegistrySnapshot(config, token);
      if (!snapshot) return jsonResponse({ error: "Registry unavailable" }, 502);
      const registry = parseRegistry({
        retrievedAt: new Date().toISOString(),
        ...snapshot,
        integrityIssues: [],
        writable: false,
        writerMode: config.writerMode,
      });
      const ledgerRows = await readDigestLedger(config, token);
      const ledger = ledgerRows.slice(1).map((r) => ({
        digestRunId: String(r[0] ?? ""),
        opportunityId: String(r[1] ?? ""),
        recipientEmail: String(r[2] ?? ""),
        status: String(r[3] ?? ""),
      }));
      const normalizedState = classifyIngestionForDigest({
        discoveryCompleted: ingestionState !== "partial_discovery",
        ingestionBlocked: ingestionState === "blocked",
        ingestionFailed: ingestionState === "failed",
        committedMutations: ingestionState === "zero_eligible" ? 0 : 1,
        eligibleAfterIngestion: ingestionState === "zero_eligible" ? 0 : registry.opportunities.length,
      });
      const plan = planDigestDelivery({
        now: new Date(),
        opportunities: registry.opportunities,
        digestRunId,
        recipients: config.allowed,
        ledger,
        ingestionState: normalizedState,
      });
      return jsonResponse({
        digestRunId,
        suppress: plan.suppress,
        reason: plan.suppressionReason,
        eligibleOpportunityIds: plan.eligible.map((o) => o.id),
        ingestionState: plan.ingestionState,
      });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch {
    return jsonResponse({ error: "Recovery gateway unavailable" }, 502);
  }
}