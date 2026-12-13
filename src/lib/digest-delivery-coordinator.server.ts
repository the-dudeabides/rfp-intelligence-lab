import { buildDigestPlanSheetRow, type IntakeOutcomeRow } from "./digest-plan-sheets.server";
import { createDigestDeliveryTransport } from "./digest-delivery-transport.server";
import { parseRegistry } from "./registry-model";
import type { RegistryConfig } from "./registry-config.server";
import {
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

export async function runDigestDeliveryCoordinator(
  config: RegistryConfig,
  clock = () => Date.now(),
): Promise<DigestDeliveryOutcome> {
  const notes: string[] = [];
  const transport = createDigestDeliveryTransport(config);
  const token = await machineAccessToken(config);
  if (!token) {
    return { attempted: 0, sent: 0, suppressed: 0, ledgerUncertain: 0, blocked: true, transport: transport.label(), notes: ["Machine registry credentials unavailable"] };
  }

  const snapshot = await readRegistrySnapshot(config, token);
  if (!snapshot) {
    return { attempted: 0, sent: 0, suppressed: 0, ledgerUncertain: 0, blocked: true, transport: transport.label(), notes: ["Registry snapshot unavailable"] };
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
    for (const email of config.allowed) {
      const scope = plan.recipientDelivery.find((r) => r.email.toLowerCase() === email.toLowerCase());
      const pendingIds = scope?.retryOpportunityIds?.length
        ? scope.retryOpportunityIds
        : eligible.map((o) => o.id).filter((id) => !(scope?.sentOpportunityIds ?? []).includes(id));
      if (!pendingIds.length) continue;

      const attemptId = newAttemptId();
      const oppSubset = eligible.filter((o) => pendingIds.includes(o.id));
      attempted++;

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

      const send = await transport.send({
        digestRunId,
        discoveryRunId,
        recipientEmail: email,
        opportunities: oppSubset,
        attemptId,
      });

      if (!send.ok) {
        for (const id of pendingIds) {
          await updateDigestLedgerStatus(config, token, digestRunId, id, email, attemptId, "FAILED", new Date(clock()).toISOString());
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
        notes.push(`${digestRunId}/${email}: email succeeded but ledger confirmation incomplete — retry may duplicate delivery`);
      } else {
        sent++;
      }
    }
  }

  return { attempted, sent, suppressed, ledgerUncertain, blocked: false, transport: transport.label(), notes };
}