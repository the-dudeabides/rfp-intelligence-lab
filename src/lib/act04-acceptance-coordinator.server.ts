import { acceptanceIsolationViolation } from "./acceptance-infrastructure.server";
import { discoveryStagingQueueHeaders, intakeHeaders, mutationReceiptHeaders } from "./coordination-contract";
import { intakePayloadDigest, newIntakeId, parseDiscoveryIntake } from "./discovery-intake";
import { transactionalQueueDiscoveryIntake } from "./discovery-intake-transaction.server";
import { planZeroRun } from "./ingestion-planner";
import { registryIntegrity } from "./registry-integrity";
import type { RegistryConfig } from "./registry-config.server";
import { withAuthoritativeCanonicalMutation } from "./canonical-mutation.server";
import { runWriterSafetyPreflight } from "./writer-safety-preflight.server";
import { parseWriterAuthorityMode, writerAuthorityConfigFromEnv } from "./writer-authority.server";
import { appendMutationReceipt, applyAppends, machineAccessToken, readRange, readRangeForSpreadsheet, readRegistrySnapshot, updateIntakeStatusRow, updateRangeForSpreadsheet } from "./sheets-registry.server";

export const ACT04_STAGE_ID = "ACT-03-SCHED-001";
export const ACT04_RUN_ID = "RFP-RUN-ACT-03-SCHED-001";
export const ACT04_REQUEST_ID = "req-act-03-sched-001";
export const ACT04_REGISTRY = "1EOi1bImMpaww8UxKEm5sAu-LlRiYsLTk2ctAAmCqjkQ";
export const ACT04_STAGING = "1oJL_Jeq5VeqGzTWJtXJdBxzwo-xPg-17epJlfw1s_k0";
export const ACT04_ORIGIN = "https://rfp-intelligence-lab-git-feat-rfp-activa-66c3e4-joshhirsch-7930.vercel.app";
const ACT04_DB = "https://pcccjzfiidkulktblqmr.supabase.co";
const submittedAt = "2026-12-15T04:00:00Z";
const bundle = { row: [ACT04_RUN_ID, "2026-12-14", "ACT-03 scheduler synthetic", 0, "Acceptance-only synthetic fixture"] };
const fixture = { schemaVersion: 1 as const, discoveryRunId: ACT04_RUN_ID, requestId: ACT04_REQUEST_ID, submittedAt, kind: "zero_run" as const, bundle };
const digest = intakePayloadDigest(fixture);
const intakeId = newIntakeId(ACT04_RUN_ID, ACT04_REQUEST_ID);
const expectedStage = [1, ACT04_STAGE_ID, ACT04_RUN_ID, ACT04_REQUEST_ID, digest, submittedAt, "zero_run", JSON.stringify(fixture), "Synthetic one-shot scheduled transport", "{}", submittedAt];
const expectedCommand = { kind: "zero", row: bundle.row };
const receiptPayload = JSON.stringify(expectedCommand);
const expectedPayload = JSON.stringify({ command: { kind: "zero_run", row: bundle.row }, digest });
export type Act04Checkpoint = "after-intake" | "after-commit" | "complete";

function binding(env: unknown, key: string): string {
  const b = (env && typeof env === "object" ? env : {}) as Record<string, unknown>;
  return typeof b[key] === "string" ? String(b[key]).trim() : (process.env[key] || "").trim();
}

/** Narrow, branch-scoped certification only. Never turns on the production writeback switch. */
export function act04IsolationViolation(config: RegistryConfig, env: unknown): string | null {
  if (binding(env, "RFP_ACT04_ACCEPTANCE_COORDINATOR_ENABLED") !== "true") return "ACT-04 authorization disabled";
  if (binding(env, "RFP_ACCEPTANCE_MODE") !== "true" || acceptanceIsolationViolation(env, config)) return "ACT-04 requires acceptance isolation";
  if (config.origin !== ACT04_ORIGIN || config.sheet !== ACT04_REGISTRY || config.discoveryStagingSheet !== ACT04_STAGING) return "ACT-04 acceptance target mismatch";
  if (parseWriterAuthorityMode(env) !== "supabase" || writerAuthorityConfigFromEnv(env).supabaseUrl.replace(/\/$/, "") !== ACT04_DB) return "ACT-04 acceptance database mismatch";
  if (binding(env, "RFP_ENABLE_WRITEBACK") !== "false" || binding(env, "RFP_DIGEST_DELIVERY_ENABLED") !== "false" || config.writeEnabled || config.digestDeliveryEnabled || config.digestTestGmailAuthorized || binding(env, "RFP_DIGEST_TEST_GMAIL_LIVE") === "true" || binding(env, "RFP_DISCOVERY_STAGING_DRAIN_ENABLED") !== "false") return "ACT-04 requires production and general drain switches off";
  return null;
}

function exact(a: unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
function header(rows: unknown[][], expected: readonly string[]): boolean {
  return !!rows[0] && exact(rows[0], expected);
}
function matches(rows: unknown[][], index: number, value: string) {
  return rows.map((row, i) => ({ row, i })).filter(x => x.i > 0 && x.row[index] === value);
}

export async function runAct04Acceptance(config: RegistryConfig, env: unknown, checkpoint: Act04Checkpoint, clock = () => Date.now()) {
  const deny = (reason: string) => ({ ok: false as const, reason });
  const violation = act04IsolationViolation(config, env);
  if (violation) return deny(violation);
  const preflight = await runWriterSafetyPreflight(env, config, { requireOperationalSupabase: true, requireWriteback: false, requireKnownAdministrativePause: true, relaxedWriterMode: true });
  if (!preflight.ok || preflight.authorityMode !== "supabase" || preflight.administrativePause !== false) return deny("ACT-04 writer preflight blocked");
  const token = await machineAccessToken(config);
  if (!token) return deny("Machine token unavailable");
  const authority = preflight.authority;
  const acquired = await authority.tryAcquire({ owner: "act04-" + crypto.randomUUID(), windowId: "act04-acceptance", mode: "intelligence", ttlMs: 120000, now: clock() });
  if (!acquired.ok) return deny(acquired.reason);
  const session = acquired.session;
  const verify = () => authority.verify(session, clock());
  const readStage = () => readRangeForSpreadsheet(config.discoveryStagingSheet, token, "Discovery staging!A:N");
  const readIntake = () => readRange(config, token, "Discovery intake!A:K");
  const readReceipts = () => readRange(config, token, "Mutation receipts!A:F");
  try {
    const stage = await readStage();
    const found = matches(stage, 1, ACT04_STAGE_ID);
    if (!header(stage, discoveryStagingQueueHeaders) || found.length !== 1 || !exact(found[0]!.row.slice(0,11), expectedStage)) return deny("ACT-04 staging identity or digest mismatch");
    const staged = found[0]!;
    if (!["PENDING", "ACKED"].includes(String(staged.row[11])) || staged.row[13]) return deny("Unexpected staging acknowledgement");
    const parsed = parseDiscoveryIntake(fixture);
    if (!parsed.ok || JSON.stringify({ command: parsed.command, digest }) !== expectedPayload) return deny("Fixture schema invalid");
    const before = await readIntake();
    if (!header(before, intakeHeaders)) return deny("Intake header invalid");
    const prior = matches(before, 0, intakeId);
    if (prior.length > 1 || (prior.length === 1 && (prior[0]!.row[5] !== expectedPayload || prior[0]!.row[1] !== ACT04_RUN_ID || prior[0]!.row[2] !== ACT04_REQUEST_ID))) return deny("Intake identity conflict");
    if (staged.row[11] === "ACKED" && prior.length !== 1) return deny("Acknowledged staging row missing intake");
    if (!(await verify())) return deny("Writer lost before intake");
    const queued = await transactionalQueueDiscoveryIntake(config, env, intakeId, expectedPayload, digest, { discoveryRunId: ACT04_RUN_ID, requestId: ACT04_REQUEST_ID, submittedAt, kind: "zero_run" });
    if (queued.status !== "queued" && queued.status !== "duplicate") return deny("Intake not confirmed: " + queued.status);
    const intake = await readIntake();
    const entries = matches(intake, 0, intakeId);
    if (!header(intake, intakeHeaders) || entries.length !== 1 || entries[0]!.row[5] !== expectedPayload || !["PENDING","COMMITTED"].includes(String(entries[0]!.row[6]))) return deny("Intake readback invalid");
    if (checkpoint === "after-intake") return { ok: true as const, checkpoint, intake: queued.status, stagingAck: staged.row[11], requestId: ACT04_REQUEST_ID };
    const liveStage = await readStage();
    const live = matches(liveStage, 1, ACT04_STAGE_ID);
    if (!header(liveStage, discoveryStagingQueueHeaders) || live.length !== 1 || !exact(live[0]!.row.slice(0,11), expectedStage) || live[0]!.row[13]) return deny("Staging changed before acknowledgement");
    if (live[0]!.row[11] === "PENDING") {
      if (!(await verify()) || !(await updateRangeForSpreadsheet(config.discoveryStagingSheet, token, `Discovery staging!L${live[0]!.i+1}:N${live[0]!.i+1}`, [["ACKED", new Date(clock()).toISOString(), ""]]))) return deny("Staging acknowledgement unconfirmed");
    } else if (live[0]!.row[11] !== "ACKED") return deny("Unexpected live acknowledgement");
    const ackRead = matches(await readStage(), 1, ACT04_STAGE_ID);
    if (ackRead.length !== 1 || !exact(ackRead[0]!.row.slice(0,11), expectedStage) || ackRead[0]!.row[11] !== "ACKED" || !ackRead[0]!.row[12] || ackRead[0]!.row[13]) return deny("Staging acknowledgement readback failed");
    const priorReceipts = await readReceipts();
    if (!header(priorReceipts, mutationReceiptHeaders)) return deny("Receipt header invalid");
    const existing = matches(priorReceipts, 1, ACT04_REQUEST_ID);
    if (existing.length > 1 || (existing.length === 1 && (existing[0]!.row[0] !== "coordinator" || existing[0]!.row[2] !== receiptPayload || existing[0]!.row[3] !== "COMMITTED"))) return deny("Receipt identity conflict");
    const snapshot = await readRegistrySnapshot(config, token);
    if (!snapshot || registryIntegrity(snapshot).length) return deny("Registry integrity failed");
    const plan = planZeroRun(snapshot, bundle.row);
    if (plan.status === "BLOCKED") return deny(plan.reason);
    const canonical = await withAuthoritativeCanonicalMutation(authority, session, ACT04_REQUEST_ID, clock, async () => {
      // A matching row alone cannot prove an authoritative commit. Unknown prior writes quarantine.
      if (plan.status !== "INSERT" || existing.length || entries[0]!.row[6] !== "PENDING" || !(await verify())) return false;
      if (!(await applyAppends(config, token, plan.appends))) return false;
      const after = await readRegistrySnapshot(config, token);
      return !!after && !registryIntegrity(after).length && planZeroRun(after, bundle.row).status === "IDENTICAL_NOOP";
    });
    if (canonical.outcome !== "committed" && canonical.outcome !== "committed_replay") return deny("Canonical mutation not confirmed: " + canonical.outcome + ": " + canonical.reason);
    const finalSnapshot = await readRegistrySnapshot(config, token);
    if (!finalSnapshot || registryIntegrity(finalSnapshot).length || planZeroRun(finalSnapshot, bundle.row).status !== "IDENTICAL_NOOP") return deny("Authoritative commit lacks exact registry projection");
    if (checkpoint === "after-commit") return { ok: true as const, checkpoint, intake: queued.status, stagingAck: "ACKED", canonical: canonical.outcome, requestId: ACT04_REQUEST_ID };
    if (!(await verify())) return deny("Writer lost before receipt");
    if (!existing.length && !(await appendMutationReceipt(config, token, ["coordinator", ACT04_REQUEST_ID, receiptPayload, "COMMITTED", "ACT-04 authoritative acceptance zero-run", new Date(clock()).toISOString()]))) return deny("Receipt projection unconfirmed; replay after readback");
    const receipts = await readReceipts();
    const terminal = matches(receipts, 1, ACT04_REQUEST_ID);
    if (!header(receipts, mutationReceiptHeaders) || terminal.length !== 1 || terminal[0]!.row[0] !== "coordinator" || terminal[0]!.row[2] !== receiptPayload || terminal[0]!.row[3] !== "COMMITTED") return deny("Terminal receipt readback failed");
    const liveIntake = await readIntake();
    const current = matches(liveIntake, 0, intakeId);
    if (!header(liveIntake, intakeHeaders) || current.length !== 1 || current[0]!.row[5] !== expectedPayload || !["PENDING","COMMITTED"].includes(String(current[0]!.row[6]))) return deny("Intake changed before terminal status");
    if (current[0]!.row[6] === "PENDING" && (!(await verify()) || !(await updateIntakeStatusRow(config, token, current[0]!.i+1, { status: "COMMITTED", outcome: "COMMITTED", principal: "coordinator", processedAt: new Date(clock()).toISOString(), rejectionReason: "" })))) return deny("Terminal intake projection unconfirmed");
    const finalIntake = matches(await readIntake(), 0, intakeId);
    if (finalIntake.length !== 1 || finalIntake[0]!.row[6] !== "COMMITTED" || finalIntake[0]!.row[7] !== "COMMITTED") return deny("Terminal intake readback failed");
    return { ok: true as const, checkpoint, intake: queued.status, stagingAck: "ACKED", canonical: canonical.outcome, receipt: "COMMITTED", requestId: ACT04_REQUEST_ID };
  } finally {
    // Release is fenced; an uncertain/in-flight mutation stays quarantined, never force-cleared.
    await authority.release(session, clock());
  }
}
