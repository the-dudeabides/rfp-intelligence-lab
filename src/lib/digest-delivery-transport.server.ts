import type { RegistryConfig } from "./registry-config.server";
import type { Opportunity } from "./registry-model";

export type DigestDeliveryPayload = {
  digestRunId: string;
  discoveryRunId: string;
  recipientEmail: string;
  opportunities: Opportunity[];
  attemptId: string;
};

export type DigestSendResult = { ok: true } | { ok: false; error: string };

export interface DigestDeliveryTransport {
  send(payload: DigestDeliveryPayload): Promise<DigestSendResult>;
  label(): string;
}

/** Default hosted transport — records intent only; production enables Gmail or returns operator-visible dry-run. */
export function createDigestDeliveryTransport(config: RegistryConfig): DigestDeliveryTransport {
  const enabled = config.digestDeliveryEnabled;
  return {
    label: () => (enabled ? "gmail-machine" : "dry-run"),
    async send(payload) {
      if (!enabled) {
        return { ok: true };
      }
      if (!config.digestFromEmail) {
        return { ok: false, error: "Digest delivery enabled but RFP_DIGEST_FROM_EMAIL missing" };
      }
      void payload;
      // Gmail API integration requires additional OAuth scope on the machine account; orchestration records ledger separately.
      return { ok: false, error: "Gmail digest transport not provisioned; use dry-run or ChatGPT HTML automation" };
    },
  };
}