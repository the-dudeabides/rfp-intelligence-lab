import { registryHeaders, registryIntegrity } from "./registry-integrity";
import type { RegistryConfig } from "./registry-config.server";
import {
  digestDeliveryPlanHeaders,
  digestDeliveryQueueHeaders,
  digestLedgerHeaders,
  discoveryRunManifestHeaders,
  discoveryStagingQueueHeaders,
  intakeHeaders,
  mutationReceiptHeaders,
  writerCoordinationHeaders,
} from "./coordination-contract";
import { parseDiscoveryRunManifestRow } from "./discovery-run-completion";

export type RegistrySnapshot = Parameters<typeof registryIntegrity>[0];

export type WriterCoordination = {
  mode: string;
  owner: string;
  windowId: string;
  fence: number;
  expiresAtMs: number;
  updatedAt: string;
  notes: string;
};

const root = (sheet: string) => `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheet)}`;

export async function machineAccessToken(config: RegistryConfig): Promise<string | null> {
  if (!config.machineRefreshToken) return null;
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.secret,
    refresh_token: config.machineRefreshToken,
    grant_type: "refresh_token",
  });
  const result = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!result.ok) return null;
  const tokens = (await result.json()) as { access_token?: string };
  return tokens.access_token ?? null;
}

export async function readRegistrySnapshot(config: RegistryConfig, token: string): Promise<RegistrySnapshot | null> {
  const target = new URL(`${root(config.sheet)}/values:batchGet`);
  for (const range of [
    "Opportunities!A:K",
    "Qualification!A:H",
    "Search runs!A:E",
    "Sources!A:C",
    "Activity!A:D",
    "Evidence!A:D",
  ]) {
    target.searchParams.append("ranges", range);
  }
  target.searchParams.set("valueRenderOption", "UNFORMATTED_VALUE");
  const result = await fetch(target, { headers: { Authorization: `Bearer ${token}` } });
  if (!result.ok) return null;
  const data = (await result.json()) as { valueRanges?: { values?: unknown[][] }[] };
  if (data.valueRanges?.length !== 6) return null;
  return {
    opportunities: data.valueRanges[0]?.values || [],
    qualification: data.valueRanges[1]?.values || [],
    runs: data.valueRanges[2]?.values || [],
    sources: data.valueRanges[3]?.values || [],
    activity: data.valueRanges[4]?.values || [],
    evidence: data.valueRanges[5]?.values || [],
  };
}

export async function readRangeForSpreadsheet(
  spreadsheetId: string,
  token: string,
  range: string,
): Promise<unknown[][]> {
  const result = await fetch(
    `${root(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!result.ok) return [];
  const data = (await result.json()) as { values?: unknown[][] };
  return data.values || [];
}

export async function updateRangeForSpreadsheet(
  spreadsheetId: string,
  token: string,
  range: string,
  values: unknown[][],
): Promise<boolean> {
  const result = await fetch(`${root(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ values }),
  });
  return result.ok;
}

export async function readRange(config: RegistryConfig, token: string, range: string): Promise<unknown[][]> {
  return readRangeForSpreadsheet(config.sheet, token, range);
}

export async function readIntakeQueue(config: RegistryConfig, token: string): Promise<unknown[][]> {
  const rows = await readRange(config, token, "Discovery intake!A:K");
  if (!rows.length) return [[...intakeHeaders]];
  if (rows[0]?.length !== intakeHeaders.length || !intakeHeaders.every((h, i) => rows[0]?.[i] === h)) return [[...intakeHeaders]];
  return rows;
}

export async function readDiscoveryStagingQueue(
  config: RegistryConfig,
  token: string,
): Promise<unknown[][]> {
  if (!config.discoveryStagingSheet) return [[...discoveryStagingQueueHeaders]];
  const rows = await readRangeForSpreadsheet(config.discoveryStagingSheet, token, "Discovery staging!A:N");
  if (!rows.length) return [[...discoveryStagingQueueHeaders]];
  if (
    rows[0]?.length !== discoveryStagingQueueHeaders.length ||
    !discoveryStagingQueueHeaders.every((h, i) => rows[0]?.[i] === h)
  ) {
    return [[...discoveryStagingQueueHeaders]];
  }
  return rows;
}

export async function appendRows(
  config: RegistryConfig,
  token: string,
  range: string,
  values: unknown[][],
): Promise<boolean> {
  const result = await fetch(
    `${root(config.sheet)}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ values }),
    },
  );
  return result.ok;
}

export async function updateCellRange(
  config: RegistryConfig,
  token: string,
  range: string,
  values: unknown[][],
): Promise<boolean> {
  const result = await fetch(`${root(config.sheet)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ values }),
  });
  return result.ok;
}

export function parseWriterCoordinationRows(rows: unknown[][]): WriterCoordination | null {
  const row = rows[1];
  if (!row) return null;
  const fence = row[3];
  return {
    mode: String(row[0] ?? "paused"),
    owner: String(row[1] ?? ""),
    windowId: String(row[2] ?? ""),
    fence: typeof fence === "number" && Number.isInteger(fence) ? fence : Number(fence) || 0,
    expiresAtMs: Number(row[4]) || 0,
    updatedAt: String(row[5] ?? ""),
    notes: String(row[6] ?? ""),
  };
}

export async function readWriterCoordination(config: RegistryConfig, token: string): Promise<WriterCoordination | null> {
  const rows = await readRange(config, token, "Writer coordination!A:G");
  return parseWriterCoordinationRows(rows);
}

export async function writeWriterCoordination(
  config: RegistryConfig,
  token: string,
  value: WriterCoordination,
): Promise<boolean> {
  return updateCellRange(config, token, "Writer coordination!A1:G2", [
    [...writerCoordinationHeaders],
  [
      value.mode,
      value.owner,
      value.windowId,
      value.fence,
      value.expiresAtMs,
      value.updatedAt,
      value.notes,
    ],
  ]);
}

export async function readMutationReceipts(config: RegistryConfig, token: string): Promise<unknown[][]> {
  const rows = await readRange(config, token, "Mutation receipts!A:F");
  if (!rows.length) return [[...mutationReceiptHeaders]];
  return rows;
}

export async function appendMutationReceipt(
  config: RegistryConfig,
  token: string,
  row: (string | number)[],
): Promise<boolean> {
  return appendRows(config, token, "Mutation receipts!A:F", [row]);
}

export async function readDigestLedger(config: RegistryConfig, token: string): Promise<unknown[][]> {
  const rows = await readRange(config, token, "Digest ledger!A:F");
  if (!rows.length) return [[...digestLedgerHeaders]];
  return rows;
}

export async function readDigestDeliveryPlan(config: RegistryConfig, token: string): Promise<unknown[][]> {
  const rows = await readRange(config, token, "Digest delivery plan!A:I");
  if (!rows.length) return [[...digestDeliveryPlanHeaders]];
  if (rows[0]?.length !== digestDeliveryPlanHeaders.length) return [[...digestDeliveryPlanHeaders]];
  return rows;
}

export async function readDiscoveryRunManifest(config: RegistryConfig, token: string): Promise<unknown[][]> {
  const rows = await readRange(config, token, "Discovery run manifest!A:H");
  if (!rows.length) return [[...discoveryRunManifestHeaders]];
  if (rows[0]?.length !== discoveryRunManifestHeaders.length) return [[...discoveryRunManifestHeaders]];
  return rows;
}

export function discoveryRunManifestMap(rows: unknown[][]) {
  const map = new Map<string, ReturnType<typeof parseDiscoveryRunManifestRow>>();
  for (const row of rows.slice(1)) {
    const parsed = parseDiscoveryRunManifestRow(row);
    if (parsed) map.set(parsed.discoveryRunId, parsed);
  }
  return map;
}

export async function readDigestDeliveryQueue(config: RegistryConfig, token: string): Promise<unknown[][]> {
  const rows = await readRange(config, token, "Digest delivery queue!A:J");
  if (!rows.length) return [[...digestDeliveryQueueHeaders]];
  if (rows[0]?.length !== digestDeliveryQueueHeaders.length) return [[...digestDeliveryQueueHeaders]];
  return rows;
}

export async function upsertDiscoveryRunManifestRow(
  config: RegistryConfig,
  token: string,
  discoveryRunId: string,
  values: string[],
): Promise<boolean> {
  const rows = await readDiscoveryRunManifest(config, token);
  const index = rows.findIndex((r, i) => i > 0 && r[0] === discoveryRunId);
  if (index < 0) return appendRows(config, token, "Discovery run manifest!A:H", [values]);
  const sheetRow = index + 1;
  return updateCellRange(config, token, `Discovery run manifest!A${sheetRow}:H${sheetRow}`, [values]);
}

export async function upsertDigestDeliveryPlanRow(
  config: RegistryConfig,
  token: string,
  discoveryRunId: string,
  values: string[],
): Promise<boolean> {
  const rows = await readDigestDeliveryPlan(config, token);
  const index = rows.findIndex((r, i) => i > 0 && r[0] === discoveryRunId);
  if (index < 0) {
    return appendRows(config, token, "Digest delivery plan!A:I", [values]);
  }
  const sheetRow = index + 1;
  return updateCellRange(config, token, `Digest delivery plan!A${sheetRow}:I${sheetRow}`, [values]);
}

export async function updateIntakeStatusRow(
  config: RegistryConfig,
  token: string,
  sheetRow: number,
  patch: {
    status: string;
    outcome: string;
    principal: string;
    processedAt: string;
    rejectionReason: string;
  },
): Promise<boolean> {
  return updateCellRange(config, token, `Discovery intake!G${sheetRow}:K${sheetRow}`, [
    [patch.status, patch.outcome, patch.principal, patch.processedAt, patch.rejectionReason],
  ]);
}

export async function tryAcquireWriterLease(
  config: RegistryConfig,
  token: string,
  next: WriterCoordination,
  priorFence: number,
): Promise<boolean> {
  const written = await writeWriterCoordination(config, token, next);
  if (!written) return false;
  const current = await readWriterCoordination(config, token);
  if (!current) return false;
  if (current.owner !== next.owner) return false;
  if (current.windowId !== next.windowId) return false;
  if (current.fence !== next.fence) return false;
  if (current.fence <= priorFence) return false;
  return true;
}

export function effectiveWriterMode(envMode: string, coordination: WriterCoordination | null, now: number): string {
  if (envMode === "paused") return "paused";
  if (!coordination || coordination.expiresAtMs <= now) return envMode;
  return coordination.mode || envMode;
}

type Target = keyof typeof registryHeaders;

export async function applyAppends(
  config: RegistryConfig,
  token: string,
  appends: { target: Target; row: (string | number)[] }[],
): Promise<boolean> {
  for (const item of appends) {
    const range = {
      opportunities: "Opportunities!A:K",
      qualification: "Qualification!A:H",
      evidence: "Evidence!A:D",
      activity: "Activity!A:D",
      runs: "Search runs!A:E",
      sources: "Sources!A:C",
    }[item.target];
    const ok = await appendRows(config, token, range, [item.row]);
    if (!ok) return false;
  }
  return true;
}

export async function appendDigestLedgerRows(
  config: RegistryConfig,
  token: string,
  rows: (string | number)[][],
): Promise<boolean> {
  if (!rows.length) return true;
  return appendRows(config, token, "Digest ledger!A:F", rows);
}

export async function updateDigestLedgerStatus(
  config: RegistryConfig,
  token: string,
  digestRunId: string,
  opportunityId: string,
  recipientEmail: string,
  attemptId: string,
  status: string,
  sentAt: string,
): Promise<boolean> {
  const rows = await readDigestLedger(config, token);
  const index = rows.findIndex(
    (r, i) =>
      i > 0 &&
      r[0] === digestRunId &&
      r[1] === opportunityId &&
      String(r[2] ?? "").toLowerCase() === recipientEmail.toLowerCase() &&
      r[5] === attemptId,
  );
  if (index < 0) return false;
  const sheetRow = index + 1;
  return updateCellRange(config, token, `Digest ledger!D${sheetRow}:E${sheetRow}`, [[status, sentAt]]);
}

export async function appendDigestDeliveryQueueRows(
  config: RegistryConfig,
  token: string,
  rows: string[][],
): Promise<boolean> {
  if (!rows.length) return true;
  return appendRows(config, token, "Digest delivery queue!A:J", rows);
}

export async function applyReplacement(
  config: RegistryConfig,
  token: string,
  opportunityId: string,
  row: (string | number)[],
  snapshot: RegistrySnapshot,
): Promise<boolean> {
  const index = snapshot.opportunities.findIndex((r, i) => i > 0 && r[0] === opportunityId);
  if (index < 1) return false;
  const sheetRow = index + 1;
  return updateCellRange(config, token, `Opportunities!A${sheetRow}:K${sheetRow}`, [row]);
}