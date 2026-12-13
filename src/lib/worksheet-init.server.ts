import {
  digestDeliveryPlanHeaders,
  digestDeliveryQueueHeaders,
  digestLedgerHeaders,
  discoveryRunManifestHeaders,
  intakeHeaders,
  mutationReceiptHeaders,
  writerCoordinationHeaders,
} from "./coordination-contract";
import type { RegistryConfig } from "./registry-config.server";
import { machineAccessToken, readRange, updateCellRange } from "./sheets-registry.server";

export type WorksheetInitSpec = {
  title: string;
  headerRange: string;
  headers: readonly string[];
  bootstrapValues?: (string | number)[][];
};

function endColumn(count: number): string {
  return String.fromCharCode(64 + count);
}

export const auxiliaryWorksheetSpecs: WorksheetInitSpec[] = [
  {
    title: "Discovery intake",
    headerRange: `Discovery intake!A1:${endColumn(intakeHeaders.length)}1`,
    headers: intakeHeaders,
  },
  {
    title: "Writer coordination",
    headerRange: `Writer coordination!A1:${endColumn(writerCoordinationHeaders.length)}2`,
    headers: writerCoordinationHeaders,
    bootstrapValues: [["paused", "", "", 0, 0, new Date(0).toISOString(), "Initialized"]],
  },
  {
    title: "Mutation receipts",
    headerRange: `Mutation receipts!A1:${endColumn(mutationReceiptHeaders.length)}1`,
    headers: mutationReceiptHeaders,
  },
  {
    title: "Digest ledger",
    headerRange: `Digest ledger!A1:${endColumn(digestLedgerHeaders.length)}1`,
    headers: digestLedgerHeaders,
  },
  {
    title: "Digest delivery plan",
    headerRange: `Digest delivery plan!A1:${endColumn(digestDeliveryPlanHeaders.length)}1`,
    headers: digestDeliveryPlanHeaders,
  },
  {
    title: "Discovery run manifest",
    headerRange: `Discovery run manifest!A1:${endColumn(discoveryRunManifestHeaders.length)}1`,
    headers: discoveryRunManifestHeaders,
  },
  {
    title: "Digest delivery queue",
    headerRange: `Digest delivery queue!A1:${endColumn(digestDeliveryQueueHeaders.length)}1`,
    headers: digestDeliveryQueueHeaders,
  },
];

export type WorksheetInitResult = {
  title: string;
  ok: boolean;
  action: "verified" | "initialized" | "skipped_missing_tab";
  detail: string;
};

async function tabExists(config: RegistryConfig, token: string, title: string): Promise<boolean> {
  const result = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.sheet)}?fields=sheets.properties.title`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!result.ok) return false;
  const data = (await result.json()) as { sheets?: { properties?: { title?: string } }[] };
  return (data.sheets ?? []).some((s) => s.properties?.title === title);
}

async function headerMatches(config: RegistryConfig, token: string, spec: WorksheetInitSpec): Promise<boolean> {
  const rows = await readRange(config, token, spec.headerRange.replace(/2$/, "1"));
  const row = rows[0];
  if (!row || row.length !== spec.headers.length) return false;
  return spec.headers.every((h, i) => row[i] === h);
}

export async function initializeAuxiliaryWorksheets(config: RegistryConfig): Promise<WorksheetInitResult[]> {
  const token = await machineAccessToken(config);
  if (!token) {
    return auxiliaryWorksheetSpecs.map((spec) => ({
      title: spec.title,
      ok: false,
      action: "skipped_missing_tab" as const,
      detail: "Machine registry credentials unavailable",
    }));
  }

  const results: WorksheetInitResult[] = [];
  for (const spec of auxiliaryWorksheetSpecs) {
    const exists = await tabExists(config, token, spec.title);
    if (!exists) {
      results.push({
        title: spec.title,
        ok: false,
        action: "skipped_missing_tab",
        detail: "Worksheet tab not present — create tab manually then rerun init",
      });
      continue;
    }
    const matches = await headerMatches(config, token, spec);
    if (matches) {
      results.push({ title: spec.title, ok: true, action: "verified", detail: "Headers match coordination contract" });
      continue;
    }
    const values = spec.bootstrapValues ? [[...spec.headers], ...spec.bootstrapValues] : [[...spec.headers]];
    const ok = await updateCellRange(config, token, spec.headerRange, values);
    results.push({
      title: spec.title,
      ok,
      action: "initialized",
      detail: ok ? "Headers written (idempotent on matching rerun)" : "Header write failed",
    });
  }
  return results;
}