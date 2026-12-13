import type { WriterAuthorityStore, WriterSession } from "./writer-authority.server";

export type CanonicalMutationOutcome = "committed" | "blocked" | "uncertain";

export async function withAuthoritativeCanonicalMutation(
  authority: WriterAuthorityStore,
  session: WriterSession,
  requestId: string,
  clock: () => number,
  commit: () => Promise<boolean>,
): Promise<{ outcome: CanonicalMutationOutcome; reason: string }> {
  const now = clock();
  if (!authority.verify(session, now)) {
    return { outcome: "blocked", reason: "Writer authority session invalid before canonical mutation" };
  }
  const gate = await authority.beginCanonicalMutation(session, requestId, now);
  if (!gate.ok) {
    return { outcome: "blocked", reason: gate.reason };
  }
  let sheetsOk = false;
  try {
    sheetsOk = await commit();
  } catch {
    await authority.endCanonicalMutation(session, requestId, "uncertain");
    return { outcome: "uncertain", reason: "Canonical Sheets mutation threw; reconcile by request ID" };
  }
  if (!sheetsOk) {
    await authority.endCanonicalMutation(session, requestId, "uncertain");
    return { outcome: "uncertain", reason: "Canonical Sheets mutation not confirmed" };
  }
  await authority.endCanonicalMutation(session, requestId, "committed");
  return { outcome: "committed", reason: "" };
}