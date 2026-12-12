import { z } from "zod";
import type { InsertBundle, RevisionBundle } from "./ingestion-planner";
import { intakeKinds } from "./coordination-contract";

const cell = z.union([z.string(), z.number()]);
const rfpId = z.string().regex(/^RFP-[A-Za-z0-9_-]{1,180}$/);
const runId = z.string().regex(/^RFP-RUN-[A-Za-z0-9_-]+$/);
const requestId = z.string().regex(/^[-a-zA-Z0-9_]{8,128}$/);

const insertBundleSchema = z.object({
  opportunity: z.array(cell).length(11),
  qualification: z.array(cell).length(8),
  evidence: z.array(cell).length(4),
  activity: z.array(cell).length(4),
  run: z.array(cell).length(5),
});

const revisionBundleSchema = z.object({
  expected: z.array(cell).length(11),
  opportunity: z.array(cell).length(11),
  evidence: z.array(cell).length(4),
  activity: z.array(cell).length(4),
  run: z.array(cell).length(5),
  kind: z.enum(["amendment", "closure"]),
  verifiedByResearch: z.literal(true),
});

export const discoveryIntakeSchema = z.object({
  schemaVersion: z.literal(1),
  discoveryRunId: runId,
  requestId,
  submittedAt: z.string().min(10).max(40),
  kind: z.enum(intakeKinds),
  bundle: z.union([insertBundleSchema, z.object({ row: z.array(cell).length(5) }), revisionBundleSchema]),
});

export type DiscoveryIntakePayload = z.infer<typeof discoveryIntakeSchema>;

export type ParsedIntakeCommand =
  | { kind: "insert"; bundle: InsertBundle }
  | { kind: "zero_run"; row: (string | number)[] }
  | { kind: "revision"; bundle: RevisionBundle };

export function parseDiscoveryIntake(body: unknown):
  | { ok: true; payload: DiscoveryIntakePayload; command: ParsedIntakeCommand }
  | { ok: false; reason: string } {
  const parsed = discoveryIntakeSchema.safeParse(body);
  if (!parsed.success) return { ok: false, reason: "Invalid discovery intake schema" };
  const payload = parsed.data;
  if (payload.kind === "insert") {
    if (!("opportunity" in payload.bundle)) return { ok: false, reason: "Insert bundle required" };
    return { ok: true, payload, command: { kind: "insert", bundle: payload.bundle as InsertBundle } };
  }
  if (payload.kind === "zero_run") {
    if (!("row" in payload.bundle)) return { ok: false, reason: "Zero-run row required" };
    return { ok: true, payload, command: { kind: "zero_run", row: payload.bundle.row } };
  }
  if (!("expected" in payload.bundle)) return { ok: false, reason: "Revision bundle required" };
  return { ok: true, payload, command: { kind: "revision", bundle: payload.bundle as RevisionBundle } };
}

export function intakePayloadDigest(payload: DiscoveryIntakePayload): string {
  return JSON.stringify([payload.discoveryRunId, payload.requestId, payload.kind, payload.bundle]);
}

export function newIntakeId(discoveryRunId: string, requestId: string): string {
  return `${discoveryRunId}:${requestId}`;
}