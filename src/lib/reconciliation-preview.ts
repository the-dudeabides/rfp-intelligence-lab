import { registryIntegrity } from "./registry-integrity";
import { planInsert, planRevision, planZeroRun } from "./ingestion-planner";
import type { ParsedIntakeCommand } from "./discovery-intake";

export type ReconciliationPreviewItem = {
  requestId: string;
  status: "WOULD_COMMIT" | "NOOP" | "BLOCKED";
  reason: string;
};

export function reconciliationPreview(snapshot: Parameters<typeof registryIntegrity>[0], commands: { requestId: string; command: ParsedIntakeCommand }[]): ReconciliationPreviewItem[] {
  if (registryIntegrity(snapshot).length) {
    return commands.map((c) => ({ requestId: c.requestId, status: "BLOCKED", reason: "Baseline integrity failed" }));
  }
  const state = structuredClone(snapshot);
  const out: ReconciliationPreviewItem[] = [];
  for (const entry of commands) {
    const { command, requestId } = entry;
    const plan =
      command.kind === "insert"
        ? planInsert(state, command.bundle)
        : command.kind === "revision"
          ? planRevision(state, command.bundle)
          : planZeroRun(state, command.row);
    if (plan.status === "BLOCKED") {
      out.push({ requestId, status: "BLOCKED", reason: plan.reason });
      continue;
    }
    if (plan.status === "IDENTICAL_NOOP") {
      out.push({ requestId, status: "NOOP", reason: plan.reason });
      continue;
    }
    out.push({ requestId, status: "WOULD_COMMIT", reason: plan.reason });
    if ("replacement" in plan && plan.replacement) {
      const replacement = plan.replacement;
      state.opportunities = state.opportunities.map((row, i) => (i && row[0] === replacement.id ? replacement.row.slice() : row));
    }
    for (const append of plan.appends) state[append.target].push(append.row.slice());
  }
  return out;
}