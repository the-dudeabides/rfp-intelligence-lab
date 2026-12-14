import { buildDigestPlanSheetRow, type IntakeOutcomeRow } from "./digest-plan-sheets.server";
import {
  createDigestDeliveryAuthorityStore,
  type DigestDeliveryAuthorityStore,
  type DigestDeliveryLifecycleStatus,
} from "./digest-delivery-authority.server";
import { createDigestDeliveryTransport, type DigestTransportMode } from "./digest-delivery-transport.server";
import { SYNTHETIC_DIGEST_OPPORTUNITIES } from "./digest-email-html.server";
import { parseRegistry, type Registry } from "./registry-model";
import type { RegistryConfig } from "./registry-config.server";
import { runWriterSafetyPreflight } from "./writer-safety-preflight.server";
import {
  appendDigestDeliveryQueueRows,
  appendDigestLedgerRows,
  discoveryRunManifestMap,
  machineAccessToken,
  readDigestDeliveryPlan,
  readDigestLedger,
  readDiscoveryRunManifest,
  readIntakeQueue,
  readRegistrySnapshot,
  updateDigestLedgerStatus,
} from "./sheets-registry.server";

export type DigestDeliveryOutcome = {
  attempted: number;
  sent: number;
  suppressed: number;
  ledgerUncertain: number;
  blocked: boolean;
  transport: string;
  notes: string[];
};

export type DigestDeliveryOptions = {
  env?: unknown;
  allowIsolatedMemoryAuthority?: boolean;
  syntheticTest?: boolean;
};

function intakeOutcomes(rows: unknown[][]): IntakeOutcomeRow[] {
  return rows.slice(1).map((r) => ({
    discoveryRunId: String(r[1] ?? ""),
    requestId: String(r[2] ?? ""),
    status: String(r[6] ?? ""),
    outcome: String(r[7] ?? ""),
  }));
}

function newAttemptId(): string {
  return `ATT-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function activeSendingConflict(
  ledger: { digestRunId: string; recipientEmail: string; status: string }[],
  digestRunId: string,
  recipientEmail: string,
): boolean {
  const email = recipientEmail.toLowerCase();
  return ledger.some(
    (r) =>
      r.digestRunId === digestRunId &&
      r.recipientEmail.toLowerCase() === email &&
      (r.status === "SENDING" || r.status === "QUARANTINED"),
  );
}

async function projectQueueLease(
  config: RegistryConfig,
  token: string,
  input: {
    attemptId: string;
    digestRunId: string;
    discoveryRunId: string;
    recipientEmail: string;
    opportunityIds: string[];
    queueStatus: string;
  },
  clock: () => number,
): Promise<void> {
  const nowIso = new Date(clock()).toISOString();
  await appendDigestDeliveryQueueRows(config, token, [
    [
      input.attemptId,
      input.digestRunId,
      input.discoveryRunId,
      input.recipientEmail,
      JSON.stringify(input.opportunityIds),
      input.queueStatus,
      "delivery-coordinator",
      nowIso,
      nowIso,
      "",
    ],
  ]);
}

function sheetsLedgerStatus(authoritative: DigestDeliveryLifecycleStatus): string {
  if (authoritative === "FAILED_RETRYABLE") return "FAILED";
  return authoritative;
}

/**
 * External Gmail transport is invoked only after: authoritative claim succeeds,
 * CLAIMED→SENDING is granted by the database (administrative pause enforced there),
 * Sheets ledger rows are staged, and verify() still holds the attempt fence.
 * Authoritative `already_delivered` short-circuits before any provider request.
 */
async function repairAuthoritativeDeliveryProjections(input: {
  config: RegistryConfig;
  token: string;
  digestRunId: string;
  discoveryRunId: string;
  email: string;
  attemptId: string;
  opportunityIds: string[];
  providerMessageId: string;
  ledger: { digestRunId: string; opportunityId: string; recipientEmail: string; status: string }[];
  clock: () => number;
  notes: string[];
  counters: { sent: number; ledgerUncertain: number };
}): Promise<void> {
  const {
    config,
    token,
    digestRunId,
    discoveryRunId,
    email,
    attemptId,
    opportunityIds,
    providerMessageId,
    ledger,
    clock,
    notes,
    counters,
  } = input;
  const nowIso = new Date(clock()).toISOString();
  let ledgerConfirmed = true;
  for (const id of opportunityIds) {
    const existing = ledger.find(
      (r) =>
        r.digestRunId === digestRunId &&
        r.opportunityId === id &&
        r.recipientEmail.toLowerCase() === email.toLowerCase(),
    );
    if (existing?.status === "SENT") continue;
    const ok = await updateDigestLedgerStatus(
      config,
      token,
      digestRunId,
      id,
      email,
      attemptId,
      "SENT",
      nowIso,
    );
    if (!ok) ledgerConfirmed = false;
    if (existing) existing.status = "SENT";
    else {
      ledger.push({ digestRunId, opportunityId: id, recipientEmail: email, status: "SENT" });
    }
  }
  await projectQueueLease(
    config,
    token,
    {
      attemptId,
      digestRunId,
      discoveryRunId,
      recipientEmail: email,
      opportunityIds,
      queueStatus: "SENT",
    },
    clock,
  );
  if (ledgerConfirmed) {
    counters.sent++;
    notes.push(`${digestRunId}/${email}: authoritative SENT replay (${providerMessageId}); projection repaired without resend`);
  } else {
    counters.ledgerUncertain++;
    notes.push(
      `${digestRunId}/${email}: authoritative SENT (${providerMessageId}); Sheets ledger incomplete — projection repair only`,
    );
  }
}

async function deliverOneRecipient(input: {
  config: RegistryConfig;
  token: string;
  transport: ReturnType<typeof createDigestDeliveryTransport>;
  authority: DigestDeliveryAuthorityStore;
  digestRunId: string;
  discoveryRunId: string;
  email: string;
  pendingIds: string[];
  oppSubset: Parameters<ReturnType<typeof createDigestDeliveryTransport>["send"]>[0]["opportunities"];
  registry: Parameters<ReturnType<typeof createDigestDeliveryTransport>["send"]>[0]["registry"];
  ledger: { digestRunId: string; opportunityId: string; recipientEmail: string; status: string }[];
  clock: () => number;
  notes: string[];
  counters: { attempted: number; sent: number; ledgerUncertain: number };
}): Promise<void> {
  const {
    config,
    token,
    transport,
    authority,
    digestRunId,
    discoveryRunId,
    email,
    pendingIds,
    oppSubset,
    registry,
    ledger,
    clock,
    notes,
    counters,
  } = input;

  if (activeSendingConflict(ledger, digestRunId, email)) {
    counters.ledgerUncertain++;
    notes.push(`${digestRunId}/${email}: concurrent or quarantined ledger row; excluded from this attempt`);
    return;
  }

  const attemptId = newAttemptId();
  const claim = await authority.claim({
    attemptId,
    digestRunId,
    discoveryRunId,
    recipientEmail: email,
    opportunityIds: pendingIds,
    workerOwner: "delivery-coordinator",
    now: clock(),
  });
  if (!claim.ok) {
    if (claim.alreadyDelivered && claim.authoritativeAttemptId) {
      const oppIds = claim.opportunityIds?.length ? claim.opportunityIds : pendingIds;
      await repairAuthoritativeDeliveryProjections({
        config,
        token,
        digestRunId,
        discoveryRunId: claim.discoveryRunId || discoveryRunId,
        email,
        attemptId: claim.authoritativeAttemptId,
        opportunityIds: oppIds,
        providerMessageId: claim.providerMessageId || "",
        ledger,
        clock,
        notes,
        counters,
      });
      return;
    }
    notes.push(`${digestRunId}/${email}: ${claim.reason}`);
    return;
  }

  counters.attempted++;

  await projectQueueLease(
    config,
    token,
    { attemptId, digestRunId, discoveryRunId, recipientEmail: email, opportunityIds: pendingIds, queueStatus: "LEASED" },
    clock,
  );

  const toSending = await authority.transition({
    attemptId,
    fence: claim.fence,
    fromStatus: "CLAIMED",
    toStatus: "SENDING",
    now: clock(),
  });
  if (!toSending.ok) {
    notes.push(`${digestRunId}/${email}: could not enter SENDING (${toSending.reason})`);
    return;
  }

  const ledgerStaged: (string | number)[][] = pendingIds.map((id) => [
    digestRunId,
    id,
    email,
    "SENDING",
    "",
    attemptId,
  ]);
  if (!(await appendDigestLedgerRows(config, token, ledgerStaged))) {
    await authority.transition({
      attemptId,
      fence: claim.fence,
      fromStatus: "SENDING",
      toStatus: "QUARANTINED",
      failureClass: "projection_failure",
      detail: "ledger_staging_failed",
      now: clock(),
    });
    counters.ledgerUncertain++;
    notes.push(`${digestRunId}/${email}: ledger staging failed; attempt quarantined`);
    return;
  }
  for (const staged of ledgerStaged) {
    ledger.push({
      digestRunId: String(staged[0]),
      opportunityId: String(staged[1]),
      recipientEmail: String(staged[2]),
      status: String(staged[3]),
    });
  }

  if (!(await authority.verify(attemptId, claim.fence, clock()))) {
    counters.ledgerUncertain++;
    notes.push(`${digestRunId}/${email}: delivery ownership lost before provider send`);
    return;
  }

  const send = await transport.send({
    digestRunId,
    discoveryRunId,
    recipientEmail: email,
    opportunities: oppSubset,
    attemptId,
    registry,
  });

  if (!send.ok) {
    const target: DigestDeliveryLifecycleStatus = send.quarantine ? "QUARANTINED" : "FAILED_RETRYABLE";
    await authority.transition({
      attemptId,
      fence: claim.fence,
      fromStatus: "SENDING",
      toStatus: target,
      failureClass: send.failureClass || "",
      detail: send.error,
      now: clock(),
    });
    const sheetStatus = sheetsLedgerStatus(target);
    for (const id of pendingIds) {
      await updateDigestLedgerStatus(config, token, digestRunId, id, email, attemptId, sheetStatus, new Date(clock()).toISOString());
    }
    notes.push(`${digestRunId}/${email}: ${send.error}`);
    return;
  }

  const providerId = send.providerMessageId || `unknown-${attemptId}`;
  const sentRecorded = await authority.transition({
    attemptId,
    fence: claim.fence,
    fromStatus: "SENDING",
    toStatus: "SENT",
    providerMessageId: providerId,
    now: clock(),
  });
  if (!sentRecorded.ok) {
    counters.ledgerUncertain++;
    notes.push(
      `${digestRunId}/${email}: provider accepted (${providerId}) but authoritative SENT transition failed — reconcile before retry`,
    );
    return;
  }

  let ledgerConfirmed = true;
  for (const id of pendingIds) {
    const ok = await updateDigestLedgerStatus(
      config,
      token,
      digestRunId,
      id,
      email,
      attemptId,
      "SENT",
      new Date(clock()).toISOString(),
    );
    if (!ok) ledgerConfirmed = false;
  }

  await projectQueueLease(
    config,
    token,
    { attemptId, digestRunId, discoveryRunId, recipientEmail: email, opportunityIds: pendingIds, queueStatus: "SENT" },
    clock,
  );

  if (!ledgerConfirmed) {
    counters.ledgerUncertain++;
    notes.push(
      `${digestRunId}/${email}: provider message ${providerId} recorded authoritatively; Sheets ledger incomplete — reconcile projection only`,
    );
  } else {
    counters.sent++;
    notes.push(`${digestRunId}/${email}: sent (${providerId})`);
  }
}

/**
 * Isolated simulated acceptance — synthetic fixtures only; no production Sheets or email.
 */
export async function runSyntheticDigestDeliveryTest(
  config: RegistryConfig,
  clock = () => Date.now(),
  options: DigestDeliveryOptions = {},
): Promise<DigestDeliveryOutcome> {
  const env = options.env ?? process.env;
  const notes: string[] = [];
  const transport = createDigestDeliveryTransport(config, env);
  if (transport.mode() !== "simulated") {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["Synthetic digest test requires simulated transport"],
    };
  }
  if (!config.digestTestRecipient) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["RFP_DIGEST_TEST_RECIPIENT not configured"],
    };
  }

  const preflight = await runWriterSafetyPreflight(env, config, {
    requireOperationalSupabase: false,
    requireWriteback: false,
    allowIsolatedMemoryAuthority: options.allowIsolatedMemoryAuthority === true,
  });
  if (!preflight.ok) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: preflight.reasons,
    };
  }

  const registry: Registry = {
    retrievedAt: new Date(clock()).toISOString(),
    opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
    qualification: [],
    runs: [],
    sources: [],
    integrityIssues: [],
    writable: false,
    writerMode: config.writerMode,
    evidence: [],
    activity: [],
  };

  const attemptId = newAttemptId();
  const send = await transport.send({
    digestRunId: "SYNTHETIC-CERT",
    discoveryRunId: "SYNTHETIC-CERT",
    recipientEmail: config.digestTestRecipient,
    opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
    attemptId,
    registry,
  });
  if (!send.ok) {
    return {
      attempted: 1,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: false,
      transport: transport.label(),
      notes: [send.error],
    };
  }
  return {
    attempted: 1,
    sent: 1,
    suppressed: 0,
    ledgerUncertain: 0,
    blocked: false,
    transport: transport.label(),
    notes: [`Synthetic simulated send (${send.providerMessageId || "sim"})`],
  };
}

/**
 * Narrow Gmail synthetic send — fixed test recipient and fixtures only.
 * Independent of production digest activation (`RFP_DIGEST_DELIVERY_ENABLED` must be false).
 */
export async function runSyntheticDigestDeliveryGmailTest(
  config: RegistryConfig,
  clock = () => Date.now(),
  options: DigestDeliveryOptions = {},
): Promise<DigestDeliveryOutcome> {
  if (config.digestDeliveryEnabled) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: "gmail-test",
      notes: ["Production digest delivery enabled — Gmail test path blocked"],
    };
  }
  if (!config.digestTestGmailAuthorized) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: "gmail-test",
      notes: ["RFP_DIGEST_TEST_GMAIL_AUTHORIZED not true"],
    };
  }
  if (!config.digestTestRecipient) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: "gmail-test",
      notes: ["RFP_DIGEST_TEST_RECIPIENT not configured"],
    };
  }
  const env = {
    ...(options.env ?? process.env),
    RFP_DIGEST_TRANSPORT: "gmail",
    RFP_DIGEST_TEST_GMAIL_AUTHORIZED: "true",
  } as Record<string, string>;
  const transport = createDigestDeliveryTransport(config, env);
  if (transport.mode() !== "gmail") {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["Gmail test transport not active"],
    };
  }
  const registry: Registry = {
    retrievedAt: new Date(clock()).toISOString(),
    opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
    qualification: [],
    runs: [],
    sources: [],
    integrityIssues: [],
    writable: false,
    writerMode: config.writerMode,
    evidence: [],
    activity: [],
  };
  const attemptId = newAttemptId();
  const send = await transport.send({
    digestRunId: "SYNTHETIC-GMAIL-CERT",
    discoveryRunId: "SYNTHETIC-GMAIL-CERT",
    recipientEmail: config.digestTestRecipient,
    opportunities: SYNTHETIC_DIGEST_OPPORTUNITIES,
    attemptId,
    registry,
  });
  if (!send.ok) {
    return {
      attempted: 1,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: send.quarantine ? 1 : 0,
      blocked: false,
      transport: "gmail-test",
      notes: [send.error],
    };
  }
  return {
    attempted: 1,
    sent: 1,
    suppressed: 0,
    ledgerUncertain: 0,
    blocked: false,
    transport: "gmail-test",
    notes: [`Synthetic Gmail test send (${send.providerMessageId || "gmail"})`],
  };
}

export async function runDigestDeliveryCoordinator(
  config: RegistryConfig,
  clock = () => Date.now(),
  options: DigestDeliveryOptions = {},
): Promise<DigestDeliveryOutcome> {
  if (options.syntheticTest) {
    return runSyntheticDigestDeliveryTest(config, clock, options);
  }

  const env = options.env ?? process.env;
  const notes: string[] = [];
  const transport = createDigestDeliveryTransport(config, env);
  const mode: DigestTransportMode = transport.mode();

  if (mode === "disabled") {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["Digest delivery disabled; no ledger or transport mutations"],
    };
  }

  const preflight = await runWriterSafetyPreflight(env, config, {
    requireOperationalSupabase: mode === "gmail",
    requireWriteback: false,
    allowIsolatedMemoryAuthority: options.allowIsolatedMemoryAuthority === true,
    requireKnownAdministrativePause: mode === "gmail",
  });
  if (!preflight.ok) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: preflight.reasons,
    };
  }
  if (preflight.administrativePause === true) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["Administrative pause blocks digest delivery"],
    };
  }

  const token = await machineAccessToken(config);
  if (!token) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["Machine registry credentials unavailable"],
    };
  }

  const snapshot = await readRegistrySnapshot(config, token);
  if (!snapshot) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["Registry snapshot unavailable"],
    };
  }

  const intake = await readIntakeQueue(config, token);
  const outcomes = intakeOutcomes(intake);
  const manifestRows = await readDiscoveryRunManifest(config, token);
  const manifestByRun = discoveryRunManifestMap(manifestRows);
  const planRows = await readDigestDeliveryPlan(config, token);
  const ledgerRows = await readDigestLedger(config, token);
  const ledger = ledgerRows.slice(1).map((r) => ({
    digestRunId: String(r[0] ?? ""),
    opportunityId: String(r[1] ?? ""),
    recipientEmail: String(r[2] ?? ""),
    status: String(r[3] ?? ""),
  }));

  const registry = parseRegistry({
    retrievedAt: new Date(clock()).toISOString(),
    ...snapshot,
    integrityIssues: [],
    writable: false,
    writerMode: config.writerMode,
  });

  const recipients = config.digestRecipients;
  if (!recipients.length) {
    return {
      attempted: 0,
      sent: 0,
      suppressed: 0,
      ledgerUncertain: 0,
      blocked: true,
      transport: transport.label(),
      notes: ["No configured digest recipients"],
    };
  }

  const authority = createDigestDeliveryAuthorityStore(env, preflight.authorityMode);

  const counters = { attempted: 0, sent: 0, ledgerUncertain: 0 };
  let suppressed = 0;

  for (const row of planRows.slice(1)) {
    const discoveryRunId = String(row[0] ?? "");
    const digestRunId = String(row[1] ?? "") || discoveryRunId;
    const intakeComplete = String(row[2] ?? "").toUpperCase() === "TRUE";
    const suppressDelivery = String(row[4] ?? "").toUpperCase() === "TRUE";
    if (!discoveryRunId) continue;
    if (suppressDelivery || !intakeComplete) {
      suppressed++;
      continue;
    }

    const plan = buildDigestPlanSheetRow({
      discoveryRunId,
      digestRunId,
      intakeRows: outcomes,
      snapshot,
      config,
      ledger,
      now: new Date(clock()),
      manifest: manifestByRun.get(discoveryRunId) ?? null,
    });
    if (plan.suppressDelivery) {
      suppressed++;
      notes.push(`${discoveryRunId}: ${plan.suppressionReason}`);
      continue;
    }

    const eligible = registry.opportunities.filter((o) => plan.eligibleOpportunityIds.includes(o.id));
    for (const email of recipients) {
      const scope = plan.recipientDelivery.find((r) => r.email.toLowerCase() === email.toLowerCase());
      const pendingIds = scope?.retryOpportunityIds?.length
        ? scope.retryOpportunityIds
        : eligible.map((o) => o.id).filter((id) => !(scope?.sentOpportunityIds ?? []).includes(id));
      if (!pendingIds.length) continue;

      const oppSubset = eligible.filter((o) => pendingIds.includes(o.id));

      if (mode === "dry-run" || !transport.mutatesLedger()) {
        counters.attempted++;
        const preview = await transport.send({
          digestRunId,
          discoveryRunId,
          recipientEmail: email,
          opportunities: oppSubset,
          attemptId: newAttemptId(),
          registry,
        });
        if (!preview.ok) {
          notes.push(`${digestRunId}/${email}: dry-run — ${preview.error}`);
        } else {
          notes.push(`${digestRunId}/${email}: dry-run would have sent ${oppSubset.length} opportunities`);
        }
        continue;
      }

      await deliverOneRecipient({
        config,
        token,
        transport,
        authority,
        digestRunId,
        discoveryRunId,
        email,
        pendingIds,
        oppSubset,
        registry,
        ledger,
        clock,
        notes,
        counters,
      });
    }
  }

  return {
    attempted: counters.attempted,
    sent: counters.sent,
    suppressed,
    ledgerUncertain: counters.ledgerUncertain,
    blocked: false,
    transport: transport.label(),
    notes,
  };
}