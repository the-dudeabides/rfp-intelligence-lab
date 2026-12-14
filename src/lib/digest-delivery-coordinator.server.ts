import { buildDigestPlanSheetRow, type IntakeOutcomeRow } from "./digest-plan-sheets.server";
import { createDigestDeliveryTransport, type DigestTransportMode } from "./digest-delivery-transport.server";
import { parseRegistry } from "./registry-model";
import type { RegistryConfig } from "./registry-config.server";
import { runWriterSafetyPreflight } from "./writer-safety-preflight.server";
import {
  appendDigestDeliveryQueueRows,
  appendDigestLedgerRows,
  discoveryRunManifestMap,
  machineAccessToken,
  readDigestDeliveryPlan,
  readDigestDeliveryQueue,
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

async function queueLeaseAcquire(
  config: RegistryConfig,
  token: string,
  input: {
    attemptId: string;
    digestRunId: string;
    discoveryRunId: string;
    recipientEmail: string;
    opportunityIds: string[];
  },
  clock: () => number,
): Promise<boolean> {
  const rows = await readDigestDeliveryQueue(config, token);
  const conflict = rows.slice(1).some((r) => {
    const status = String(r[5] ?? "").toUpperCase();
    return (
      String(r[1] ?? "") === input.digestRunId &&
      String(r[3] ?? "").toLowerCase() === input.recipientEmail.toLowerCase() &&
      (status === "LEASED" || status === "SENDING")
    );
  });
  if (conflict) return false;
  const nowIso = new Date(clock()).toISOString();
  return appendDigestDeliveryQueueRows(config, token, [
    [
      input.attemptId,
      input.digestRunId,
      input.discoveryRunId,
      input.recipientEmail,
      JSON.stringify(input.opportunityIds),
      "LEASED",
      "delivery-coordinator",
      nowIso,
      nowIso,
      "",
    ],
  ]);
}

export async function runDigestDeliveryCoordinator(
  config: RegistryConfig,
  clock = () => Date.now(),
  options: DigestDeliveryOptions = {},
): Promise<DigestDeliveryOutcome> {
  const env = options.env ?? process.env;
  const notes: string[] = [];
  const transport = createDigestDeliveryTransport(config, env);
  const mode: DigestTransportMode = transport.mode();

  if (mode === "disabled" && !options.syntheticTest) {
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

  const recipients = options.syntheticTest
    ? config.digestTestRecipient
      ? [config.digestTestRecipient]
      : []
    : config.digestRecipients;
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

  let attempted = 0;
  let sent = 0;
  let suppressed = 0;
  let ledgerUncertain = 0;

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

      if (activeSendingConflict(ledger, digestRunId, email)) {
        ledgerUncertain++;
        notes.push(`${digestRunId}/${email}: concurrent or quarantined delivery; excluded from this attempt`);
        continue;
      }

      const attemptId = newAttemptId();
      const oppSubset = eligible.filter((o) => pendingIds.includes(o.id));
      attempted++;

      if (mode === "dry-run" || !transport.mutatesLedger()) {
        const preview = await transport.send({
          digestRunId,
          discoveryRunId,
          recipientEmail: email,
          opportunities: oppSubset,
          attemptId,
          registry,
        });
        if (!preview.ok) {
          notes.push(`${digestRunId}/${email}: dry-run — ${preview.error}`);
        } else {
          notes.push(`${digestRunId}/${email}: dry-run would have sent ${oppSubset.length} opportunities`);
        }
        continue;
      }

      const leased = await queueLeaseAcquire(
        config,
        token,
        { attemptId, digestRunId, discoveryRunId, recipientEmail: email, opportunityIds: pendingIds },
        clock,
      );
      if (!leased) {
        notes.push(`${digestRunId}/${email}: delivery queue lease held by another worker`);
        continue;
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
        ledgerUncertain++;
        notes.push(`${digestRunId}/${email}: ledger staging failed; aborting send`);
        continue;
      }
      for (const staged of ledgerStaged) {
        ledger.push({
          digestRunId: String(staged[0]),
          opportunityId: String(staged[1]),
          recipientEmail: String(staged[2]),
          status: String(staged[3]),
        });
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
        for (const id of pendingIds) {
          const status = send.quarantine ? "QUARANTINED" : "FAILED";
          await updateDigestLedgerStatus(config, token, digestRunId, id, email, attemptId, status, new Date(clock()).toISOString());
        }
        notes.push(`${digestRunId}/${email}: ${send.error}`);
        continue;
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
      if (!ledgerConfirmed) {
        ledgerUncertain++;
        notes.push(
          `${digestRunId}/${email}: provider message ${send.providerMessageId || "unknown"} but ledger confirmation incomplete — manual reconcile before retry`,
        );
      } else {
        sent++;
        notes.push(`${digestRunId}/${email}: sent (${send.providerMessageId || "no provider id"})`);
      }
    }
  }

  return { attempted, sent, suppressed, ledgerUncertain, blocked: false, transport: transport.label(), notes };
}