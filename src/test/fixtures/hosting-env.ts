/** Canonical origin for unit tests; production and preview each set RFP_APPLICATION_ORIGIN explicitly. */
export const TEST_APPLICATION_ORIGIN = "https://rfp-intelligence-lab.lovable.app";

export function hostingTestEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    RFP_APPLICATION_ORIGIN: TEST_APPLICATION_ORIGIN,
    GOOGLE_CLIENT_ID: "test",
    GOOGLE_CLIENT_SECRET: "fixture",
    GOOGLE_SPREADSHEET_ID: "fixture",
    GOOGLE_REDIRECT_URI: `${TEST_APPLICATION_ORIGIN}/api/auth/google/callback`,
    GOOGLE_ALLOWED_EMAILS: "test@example.com",
    GOOGLE_ADDITIONAL_ALLOWED_EMAILS: "",
    ...overrides,
  };
}