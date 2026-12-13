import type { WriterAuthorityStore, WriterSession } from "./writer-authority.server";

export type CanonicalMutationOutcome = "committed" | "blocked" | "uncertain" | "in_flight" | "committed_replay";

export async function withAuthoritativeCanonicalMutation(
  authority: WriterAuthorityStore,
  session: WriterSession,
  requestId: string,
  clock: () => number,
  commit: () => Promise<boolean>,
): Promise<{ outcome: CanonicalMutationOutcome; reason: string }> {
  const now = clock();
  if (!(await authority.verify(session, now))) {
    return { outcome: "blocked", reason: "Writer authority session invalid before canonical mutation" };
  }
  const gate = await authority.beginCanonicalMutation(session, requestId, now);
  if (!gate.ok) {
    if (gate.disposition === "in_flight") {
      return { outcome: "in_flight", reason: gate.reason };
    }
    if (gate.disposition === "committed_replay") {
      return { outcome: "committed_replay", reason: gate.reason };
    }
    return { outcome: "blocked", reason: gate.reason };
  }
  let sheetsOk = false;
  try {
    sheetsOk = await commit();
  } catch {
    const end = await authority.endCanonicalMutation(session, requestId, "uncertain", clock());
    if (!end.ok) {
      return {
        outcome: "uncertain",
        reason: `Canonical Sheets mutation threw; reconcile by request ID (${end.reason})`,
      };
    }
    return { outcome: "uncertain", reason: "Canonical Sheets mutation threw; reconcile by request ID" };
  }
  if (!sheetsOk) {
    const end = await authority.endCanonicalMutation(session, requestId, "uncertain", clock());
    if (!end.ok) {
      return {
        outcome: "uncertain",
        reason: `Canonical Sheets mutation not confirmed (${end.reason})`,
      };
    }
    return { outcome: "uncertain", reason: "Canonical Sheets mutation not confirmed" };
  }
  const end = await authority.endCanonicalMutation(session, requestId, "committed", clock());
  if (!end.ok) {
    return { outcome: "uncertain", reason: `Committed locally but authority end failed: ${end.reason}` };
  }
  return { outcome: "committed", reason: "" };
}