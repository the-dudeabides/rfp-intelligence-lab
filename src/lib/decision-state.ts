// Manual decisions are append-only and do not increment the opportunity version.
// Include the last decision run in confirmation to detect stale browser views.
export function latestDecisionRun(activity: unknown[][], id: string): string | null {
  let result: string | null = null;
  for (const row of activity.slice(1)) {
    if (
      row[0] === id &&
      typeof row[2] === "string" &&
      ["APP:Archive", "APP:Restore", "APP:Shortlist", "APP:Pursue", "APP:Decline"].includes(row[2]) &&
      typeof row[3] === "string" &&
      row[3].startsWith("APP-")
    ) result = row[3];
  }
  return result;
}
