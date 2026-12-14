// Auxiliary registry worksheets. Isolated from canonical opportunity rows.
export const intakeHeaders = [
  "Intake ID",
  "Discovery run ID",
  "Request ID",
  "Submitted at",
  "Kind",
  "Payload JSON",
  "Status",
  "Outcome",
  "Principal",
  "Processed at",
  "Rejection reason",
] as const;

export const writerCoordinationHeaders = [
  "Mode",
  "Owner",
  "Window ID",
  "Fence",
  "Expires at ms",
  "Updated at",
  "Notes",
] as const;

export const mutationReceiptHeaders = [
  "Principal",
  "Request ID",
  "Payload digest",
  "Outcome status",
  "Outcome reason",
  "Recorded at",
] as const;

export const digestLedgerHeaders = [
  "Digest run ID",
  "Canonical opportunity ID",
  "Recipient email",
  "Delivery status",
  "Sent at",
  "Attempt ID",
] as const;

/** One row per discovery run; authoritative digest gating for Sheets-only automation. */
export const digestDeliveryPlanHeaders = [
  "Discovery run ID",
  "Digest run ID",
  "Intake complete",
  "Ingestion state",
  "Suppress delivery",
  "Suppression reason",
  "Eligible opportunity IDs",
  "Recipient delivery JSON",
  "Updated at",
] as const;

/** Discovery submission manifest — one row per discovery run ID. */
export const discoveryRunManifestHeaders = [
  "Discovery run ID",
  "Expected submission count",
  "Manifest request IDs JSON",
  "Submission complete",
  "Submission completed at",
  "Zero eligible declared",
  "Notes",
  "Updated at",
] as const;

export const digestDeliveryQueueHeaders = [
  "Delivery attempt ID",
  "Digest run ID",
  "Discovery run ID",
  "Recipient email",
  "Opportunity IDs JSON",
  "Status",
  "Lease owner",
  "Created at",
  "Updated at",
  "Last error",
] as const;

export const intakeStatuses = ["PENDING", "PROCESSING", "COMMITTED", "NOOP", "REJECTED", "FAILED"] as const;
export type IntakeStatus = (typeof intakeStatuses)[number];

/** Untrusted handoff queue in an isolated workbook (not the canonical registry). */
export const discoveryStagingQueueHeaders = [
  "Schema version",
  "Staging row ID",
  "Discovery run ID",
  "Request ID",
  "Payload digest",
  "Submitted at",
  "Kind",
  "Payload JSON",
  "Source evidence",
  "Run manifest JSON",
  "Staged at",
  "Ack status",
  "Acknowledged at",
  "Quarantine reason",
] as const;

export const intakeKinds = ["insert", "zero_run", "revision"] as const;
export type IntakeKind = (typeof intakeKinds)[number];

export const coordinationModes = ["paused", "manual", "intelligence"] as const;
export type CoordinationMode = (typeof coordinationModes)[number];