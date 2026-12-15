import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const MIGRATION_DIR = path.resolve(process.cwd(), "supabase/migrations");

/**
 * Legacy regression suites reset all authority tables. Only an explicit disposable
 * localhost database may run those suites; hosted acceptance is never a reset target.
 */
export function writerAuthorityDatabaseUrl(): string | null {
  const raw = process.env["RFP_DISPOSABLE_TEST_DATABASE_URL"];
  if (!raw || process.env["RFP_ALLOW_DESTRUCTIVE_POSTGRES_TESTS"] !== "true") return null;
  const target = new URL(raw);
  if (!["postgresql:", "postgres:"].includes(target.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) {
    throw new Error("Destructive regression tests require a dedicated disposable localhost database");
  }
  return raw;
}

/** Non-destructive ACT-02B uses only its explicitly named acceptance connection. */
export function acceptanceWriterAuthorityDatabaseUrl(): string | null {
  return process.env["RFP_WRITER_AUTHORITY_DATABASE_URL"] || null;
}

function assertDisposableTestEnabled(): void {
  if (!writerAuthorityDatabaseUrl()) throw new Error("Destructive PostgreSQL test execution is disabled");
}

export async function applyWriterAuthorityMigrations(client: pg.Client): Promise<void> {
  assertDisposableTestEnabled();
  const files = readdirSync(MIGRATION_DIR)
    .filter((f) => f.endsWith(".sql"))
  .sort();
  for (const file of files) {
    const sql = readFileSync(path.join(MIGRATION_DIR, file), "utf8");
    await client.query(sql);
  }
}

export async function resetWriterAuthorityState(client: pg.Client): Promise<void> {
  assertDisposableTestEnabled();
  await client.query(`
    update rfp_authority.writer_state
    set mode = 'paused', owner = '', window_id = '', fence = 0, expires_at_ms = 0,
        inflight_request_id = '', uncertain_request_id = '', uncertain_since_ms = 0,
        administrative_pause = false;
    truncate rfp_authority.mutation_audit restart identity;
    truncate rfp_authority.digest_delivery_attempt;
    truncate rfp_authority.discovery_intake_claim;
  `);
}

export async function rpcJson<T extends Record<string, unknown>>(
  client: pg.Client,
  fn: string,
  args: unknown[],
): Promise<T> {
  const placeholders = args.map((_, i) => `$${i + 1}`).join(", ");
  const { rows } = await client.query(`select public.${fn}(${placeholders}) as payload`, args);
  return rows[0]?.payload as T;
}

export function serverNowMs(): number {
  return Date.now();
}