import {dispatchWorker} from "./dispatch-worker.server";
import { controlledRun } from "./controlled-run.server";
import { certifyFixture } from "./ingestion-coordinator.server";
import { checkpoints, isolated, type Cert } from "./act05-fixture.server";
import { seal } from "./coordinator-book.server";
import { acceptanceIsolationViolation } from "./acceptance-infrastructure.server";
import { act04IsolationViolation, runAct04Acceptance, ACT04_STAGE_ID, type Act04Checkpoint } from "./act04-acceptance-coordinator.server";
import {
  guardCoordinatorOrIntakeBearer,
  guardMachineBearer,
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
import {
  runDigestDeliveryCoordinator,
  runSyntheticDigestDeliveryGmailTest,
} from "./digest-delivery-coordinator.server";
import { initializeAuxiliaryWorksheets } from "./worksheet-init.server";
import { writerAuthorityProductionReady } from "./writer-authority.server";
import { buildMaintenanceDiagnostic, diagnosticContainsNoSecrets } from "./runtime-maintenance-diagnostic.server";
import { SYNTHETIC_DIGEST_OPPORTUNITIES } from "./digest-email-html.server";
import { createDigestDeliveryTransport, previewDigestEmail } from "./digest-delivery-transport.server";
import { classifyIngestionForDigest, planDigestDelivery } from "./digest-eligibility";
import { parseRegistry } from "./registry-model";
import {
  drainDiscoveryStagingQueue,
  runDiscoveryStagingPreflight,
} from "./discovery-staging-queue.server";
import {
  machineAccessToken,
  readDigestLedger,
  readRegistrySnapshot,
} from "./sheets-registry.server";

function envFlag(env: unknown, key: string): boolean {
  const bindings = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  const raw =
    typeof bindings[key] === "string"
      ? String(bindings[key]).trim()
      : typeof process !== "undefined"
        ? (process.env[key] || "").trim()
        : "";
  return raw === "true";
}

export async function recoveryGateway(req: Request, env: unknown): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname;
  const routes = [
    "/api/discovery/intake",
    "/api/coordinator/dispatch",
    "/api/coordinator/controlled-run",
    "/api/coordinator/run",
    "/api/coordinator/acceptance-certify",
    "/api/coordinator/init-worksheets",
    "/api/mutation/receipt",
    "/api/digest/plan",
    "/api/digest/deliver",
    "/api/coordinator/runtime-auth-diagnostic",
    "/api/digest/deliver-test/preview",
    "/api/digest/deliver-test",
    "/api/digest/deliver-test/gmail",
    "/api/discovery/runtime-auth-diagnostic",
    "/api/discovery/staging/preflight",
    "/api/discovery/staging/drain",
  ];
  if (!routes.includes(path)) return null;

  const config = registryConfig(env);
  if (!config) return jsonResponse({ error: "Registry configuration incomplete" }, 503);
  if (!guardOrigin(req, config)) return jsonResponse({ error: "Use the configured application origin" }, 403);

  const acceptanceBlocked = acceptanceIsolationViolation(env, config);
  const controlled=envFlag(env,"RFP_CONTROLLED_INGESTION_ENABLED");
  if(path==="/api/coordinator/dispatch"){
    if(acceptanceBlocked)return jsonResponse({error:"Isolation required"},403);
    return dispatchWorker(req,env,config);
  }
  const supervised=String((env as Record<string,unknown>|undefined)?.["RFP_SUPERVISED_INGESTION"]??process.env["RFP_SUPERVISED_INGESTION"]??"").trim();
  if((supervised||envFlag(env,"RFP_DAILY_HANDOFF_ENABLED")||envFlag(env,"RFP_RECURRING_INGESTION_ENABLED"))&&req.method==="POST")
    return jsonResponse({error:"Dispatch only"},423);
  if(path==="/api/coordinator/controlled-run"){
    const auth=guardMachineBearer(req,config.coordinatorSecret,"RFP_COORDINATOR_SECRET");
    if(!auth.ok)return auth.response;
    if(req.method!=="POST")return jsonResponse({error:"POST required"},405);
    if(acceptanceBlocked||envFlag(env,"RFP_ACCEPTANCE_MODE")||envFlag(env,"RFP_WRITER_AUTHORITY_ALLOW_MEMORY")||
      envFlag(env,"RFP_DIGEST_TEST_SEND_AUTHORIZED")||envFlag(env,"RFP_DIGEST_TEST_GMAIL_LIVE")||
      envFlag(env,"RFP_DIGEST_TEST_GMAIL_AUTHORIZED"))return jsonResponse({error:"Isolation required"},403);
    if(!req.headers.get("content-type")?.startsWith("application/json"))return jsonResponse({error:"JSON required"},415);
    const body=await req.json().catch(()=>null);
    if(body?.mode!=="preview"&&(!controlled||!envFlag(env,"RFP_DISCOVERY_STAGING_DRAIN_ENABLED")))return jsonResponse({error:"Disabled"},423);
    try{return jsonResponse(await controlledRun(config,env,body));}
    catch{return jsonResponse({ok:false,error:"Blocked. Reconcile staging, authority and receipt before retry."},409);}
  }
  if(controlled&&req.method==="POST"&&path!=="/api/coordinator/controlled-run")
    return jsonResponse({error:"Controlled ingestion only"},423);

  try {
    if (path === "/api/discovery/runtime-auth-diagnostic" && req.method === "GET") {
      const intakeAuth = guardMachineBearer(req, config.intakeSecret, "RFP_DISCOVERY_INTAKE_SECRET");
      if (!intakeAuth.ok) return intakeAuth.response;
      const diagnostic = await buildMaintenanceDiagnostic(env, config, "intake");
      const secrets = [config.coordinatorSecret, config.machineRefreshToken, config.intakeSecret].filter(Boolean);
      if (!diagnosticContainsNoSecrets(diagnostic, secrets)) {
        return jsonResponse({ error: "Diagnostic serialization guard failed" }, 500);
      }
      return jsonResponse({
        ...diagnostic,
        discoveryRunner: {
          intakeHttpPost: "POST /api/discovery/intake",
          intakeDuplicatePolicy:
            "Transactional claim on discoveryRunId+requestId; identical digest replays without Sheets append; digest mismatch returns 409",
          coordinatorPrivilegeRequired: false,
        },
      });
    }

    if (path === "/api/coordinator/runtime-auth-diagnostic" && req.method === "GET") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      const diagnostic = await buildMaintenanceDiagnostic(env, config, "coordinator");
      const secrets = [config.coordinatorSecret, config.machineRefreshToken, config.intakeSecret].filter(Boolean);
      if (!diagnosticContainsNoSecrets(diagnostic, secrets)) {
        return jsonResponse({ error: "Diagnostic serialization guard failed" }, 500);
      }
      return jsonResponse(diagnostic);
    }

    if (path === "/api/discovery/intake" && req.method === "POST") {
      const intakeAuth = guardMachineBearer(req, config.intakeSecret, "RFP_DISCOVERY_INTAKE_SECRET");
      if (!intakeAuth.ok) return intakeAuth.response;
      if (acceptanceBlocked) return jsonResponse({ error: acceptanceBlocked }, 403);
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
      const digest = intakePayloadDigest(parsed.payload);
      const payloadJson = JSON.stringify({
        command: parsed.command,
        digest,
      });
      const queued = await queueDiscoveryIntake(
        config,
        intakeId,
        payloadJson,
        {
          discoveryRunId: parsed.payload.discoveryRunId,
          requestId: parsed.payload.requestId,
          submittedAt: parsed.payload.submittedAt,
          kind: parsed.payload.kind,
        },
        digest,
        {
          env,
          allowIsolatedMemoryAuthority: envFlag(env, "RFP_WRITER_AUTHORITY_ALLOW_MEMORY"),
        },
      );
      if (queued.status === "conflict") {
        return jsonResponse({ error: "Intake identity conflict", reason: queued.reason, intakeId }, 409);
      }
      if (queued.status === "blocked") {
        return jsonResponse({ error: "Discovery intake execution blocked", reason: queued.reason, intakeId }, 409);
      }
      if (queued.status === "uncertain") {
        return jsonResponse(
          {
            error: "Discovery intake uncertain; fenced recovery required before retry",
            reason: queued.reason,
            intakeId: queued.intakeId,
          },
          503,
        );
      }
      if (queued.status === "quarantined") {
        return jsonResponse(
          { error: "Intake queued with ambiguous Sheets projection; reconcile before retry", intakeId: queued.intakeId },
          503,
        );
      }
      if (queued.status === "unavailable") {
        return jsonResponse({ error: "Intake transactional authority unavailable", detail: queued.reason }, 503);
      }
      const queueStatus = queued.status === "duplicate" ? "DUPLICATE" : "QUEUED";
      return jsonResponse({
        ok: true,
        intakeId,
        discoveryRunId: parsed.payload.discoveryRunId,
        requestId: parsed.payload.requestId,
        status: queueStatus,
        existingQueueStatus: queued.status === "duplicate" ? queued.queueStatus : undefined,
        sheetsOutcomeColumns: "Discovery intake → Status, Outcome, Processed at",
        sheetsDigestPlan: "Digest delivery plan → Suppress delivery, Recipient delivery JSON",
        receiptLookup: `/api/mutation/receipt?principal=coordinator&requestId=${encodeURIComponent(parsed.payload.requestId)}`,
      });
    }

    if (path === "/api/coordinator/acceptance-certify" && req.method === "POST") {
      const auth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!auth.ok) return auth.response;
      if (req.headers.get("x-rfp-certification")==="ACT05") {
        if (!isolated(config,env) || !config.intakeSecret || config.intakeSecret===config.coordinatorSecret) return jsonResponse({error:"Isolation required"},403);
        const body=await req.json() as Cert & {sha:string,expires:number,authorization:string};
        if (!body || !checkpoints.includes(body.step) || !["insert","revision"].includes(body.kind)) return jsonResponse({error:"Invalid fixture"},400);
        const sha=process.env["VERCEL_GIT_COMMIT_SHA"];
        if (!sha || body.sha!==sha || !Number.isSafeInteger(body.expires) || body.expires<Date.now() || body.expires>Date.now()+120000 ||
          body.authorization!==await seal(config.intakeSecret,config.sheet,"operator",[sha,body.kind,body.step,body.expires])) return jsonResponse({error:"Authorization required"},403);
        const outcome=await certifyFixture(config,env,{step:body.step,kind:body.kind});
        return jsonResponse({sha,...outcome},outcome.blocked?409:200);
      }
      const violation = act04IsolationViolation(config, env);
      if (violation) return jsonResponse({ error: violation }, 403);
      if (!req.headers.get("content-type")?.startsWith("application/json")) return jsonResponse({ error: "JSON required" }, 415);
      let body: { stagingRowId?: string; checkpoint?: Act04Checkpoint };
      try { body = await req.json(); } catch { return jsonResponse({ error: "Invalid JSON" }, 400); }
      if (!body || body.stagingRowId !== ACT04_STAGE_ID || !["after-intake", "after-commit", "complete"].includes(body.checkpoint || "")) {
        return jsonResponse({ error: "Exact ACT-04 fixture and checkpoint required" }, 400);
      }
      const result = await runAct04Acceptance(config, env, body.checkpoint!);
      return jsonResponse(result, result.ok ? 200 : 409);
    }

    if (path === "/api/coordinator/run" && req.method === "POST") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      if (acceptanceBlocked) return jsonResponse({ error: acceptanceBlocked }, 403);
      const outcome = await runIngestionCoordinator(config, undefined, env);
      return jsonResponse({
        ok: !outcome.blocked,
        productionWriterAuthority: outcome.writerAuthorityProductionReady,
        ...outcome,
      });
    }

    if (path === "/api/coordinator/init-worksheets" && req.method === "POST") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      const results = await initializeAuxiliaryWorksheets(config);
      return jsonResponse({
        ok: results.every((r) => r.ok || r.action === "verified"),
        writerAuthorityProductionReady: await writerAuthorityProductionReady(env),
        results,
      });
    }

    if (path === "/api/digest/deliver" && req.method === "POST") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      if (acceptanceBlocked) return jsonResponse({ error: acceptanceBlocked }, 403);
      const outcome = await runDigestDeliveryCoordinator(config, undefined, { env });
      return jsonResponse({ ok: !outcome.blocked, ...outcome });
    }

    if (path === "/api/digest/deliver-test/preview" && req.method === "GET") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      if (!config.digestTestRecipient) {
        return jsonResponse({ error: "RFP_DIGEST_TEST_RECIPIENT not configured" }, 503);
      }
      const preview = await previewDigestEmail(config, {
        registry: {
          retrievedAt: new Date().toISOString(),
          opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
          qualification: [],
          runs: [],
          sources: [],
          writable: false,
          integrityIssues: [],
          writerMode: config.writerMode,
          evidence: [],
          activity: [],
        },
        opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
        digestRunId: "SYNTHETIC-CERT",
        discoveryRunId: "SYNTHETIC-CERT",
        recipientEmail: config.digestTestRecipient,
      });
      return jsonResponse({
        ok: true,
        synthetic: true,
        recipientEmail: config.digestTestRecipient,
        transport: createDigestDeliveryTransport(config, env).label(),
        ...preview,
      });
    }

    if (path === "/api/digest/deliver-test" && req.method === "POST") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      if (!config.digestTestSendAuthorized) {
        return jsonResponse({ error: "Test send not authorized (RFP_DIGEST_TEST_SEND_AUTHORIZED)" }, 403);
      }
      const outcome = await runDigestDeliveryCoordinator(config, undefined, {
        env: { ...(env as object), RFP_DIGEST_TRANSPORT: "simulated" },
        syntheticTest: true,
        allowIsolatedMemoryAuthority: true,
      });
      return jsonResponse({ ok: !outcome.blocked, synthetic: true, ...outcome });
    }

    if (path === "/api/digest/deliver-test/gmail" && req.method === "POST") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      if (!config.digestTestGmailAuthorized) {
        return jsonResponse({ error: "Gmail test send not authorized (RFP_DIGEST_TEST_GMAIL_AUTHORIZED)" }, 403);
      }
      if (config.digestDeliveryEnabled) {
        return jsonResponse({ error: "Production digest delivery must stay disabled for Gmail test path" }, 403);
      }
      let certificationRunId = req.headers.get("x-rfp-certification-run-id")?.trim() || "SYNTHETIC-GMAIL-CERT";
      let idempotencyKey = req.headers.get("x-rfp-idempotency-key")?.trim() || "";
      let simulationOnly = false;
      if (req.headers.get("content-type")?.includes("application/json")) {
        try {
          const body = (await req.json()) as {
            certificationRunId?: string;
            idempotencyKey?: string;
            simulationOnly?: boolean;
          };
          simulationOnly = body.simulationOnly === true;
          if (body.certificationRunId?.trim()) certificationRunId = body.certificationRunId.trim();
          if (body.idempotencyKey?.trim()) idempotencyKey = body.idempotencyKey.trim();
        } catch {
          return jsonResponse({ error: "Invalid JSON" }, 400);
        }
      }
      if (simulationOnly && (!envFlag(env, "RFP_ACCEPTANCE_MODE") || acceptanceBlocked || envFlag(env, "RFP_DIGEST_TEST_GMAIL_LIVE"))) {
        return jsonResponse({ error: "Simulation-only certification requires isolated acceptance mode with live Gmail disabled" }, 403);
      }
      if (!/^[-a-zA-Z0-9_]{8,128}$/.test(idempotencyKey)) {
        return jsonResponse({ error: "idempotencyKey required (8-128 chars) in body or X-RFP-Idempotency-Key" }, 400);
      }
      const outcome = await runSyntheticDigestDeliveryGmailTest(config, undefined, {
        env,
        allowIsolatedMemoryAuthority: envFlag(env, "RFP_WRITER_AUTHORITY_ALLOW_MEMORY"),
        syntheticGmailCertificationRunId: certificationRunId,
        syntheticGmailIdempotencyKey: idempotencyKey,
      });
      return jsonResponse({ ok: !outcome.blocked, synthetic: true, certificationRunId, idempotencyKey, ...outcome });
    }

    if (path === "/api/mutation/receipt" && req.method === "GET") {
      const principal = url.searchParams.get("principal") || "coordinator";
      const requestId = url.searchParams.get("requestId") || "";
      if (!/^[-a-zA-Z0-9_]{8,128}$/.test(requestId)) return jsonResponse({ error: "Invalid request ID" }, 400);
      const receiptAuth = guardCoordinatorOrIntakeBearer(req, config);
      if (!receiptAuth.ok) return receiptAuth.response;
      const receipt = await lookupMutationReceipt(config, principal, requestId, env);
      if (!receipt) return jsonResponse({ error: "Receipt not found" }, 404);
      return jsonResponse({ principal, requestId, ...receipt });
    }

    if (path === "/api/discovery/staging/preflight" && req.method === "GET") {
      const intakeAuth = guardCoordinatorOrIntakeBearer(req, config);
      if (!intakeAuth.ok) return intakeAuth.response;
      const preflight = await runDiscoveryStagingPreflight(config, env);
      return jsonResponse({
        readOnly: true,
        ...preflight,
        reconciliation:
          "Ack statuses on Discovery staging!L:N reconcile drained rows; commit drain requires RFP_DISCOVERY_STAGING_DRAIN_ENABLED=true",
      });
    }

    if (path === "/api/discovery/staging/drain" && req.method === "POST") {
      const coordinatorAuth = guardMachineBearer(req, config.coordinatorSecret, "RFP_COORDINATOR_SECRET");
      if (!coordinatorAuth.ok) return coordinatorAuth.response;
      if (acceptanceBlocked) return jsonResponse({ error: acceptanceBlocked }, 403);
      let body: { mode?: string } = {};
      if (req.headers.get("content-type")?.includes("application/json")) {
        try {
          body = (await req.json()) as { mode?: string };
        } catch {
          return jsonResponse({ error: "Invalid JSON" }, 400);
        }
      }
      const mode = body.mode === "commit" ? "commit" : "simulate";
      const drained = await drainDiscoveryStagingQueue(config, env, mode);
      return jsonResponse(drained, drained.ok ? 200 : 503);
    }

    if (path === "/api/digest/plan" && req.method === "GET") {
      const digestRunId = url.searchParams.get("digestRunId") || "";
      if (!/^[-a-zA-Z0-9_]{8,128}$/.test(digestRunId)) return jsonResponse({ error: "Invalid digest run ID" }, 400);
      const planAuth = guardCoordinatorOrIntakeBearer(req, config);
      if (!planAuth.ok) return planAuth.response;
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
        recipients: config.digestRecipients,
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

