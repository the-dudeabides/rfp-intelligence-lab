import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const MIGRATION_DIR = path.resolve(process.cwd(), "supabase/migrations");

export function writerAuthorityDatabaseUrl(): string | null {
  return (
    process.env["RFP_WRITER_AUTHORITY_DATABASE_URL"] ||
    process.env["DATABASE_URL"] ||
    process.env["SUPABASE_DB_URL"] ||
    null
  );
}

export async function applyWriterAuthorityMigrations(client: pg.Client): Promise<void> {
  const files = readdirSync(MIGRATION_DIR)
    .filter((f) => f.endsWith(".sql"))
  .sort();
  for (const file of files) {
    const sql = readFileSync(path.join(MIGRATION_DIR, file), "utf8");
    await client.query(sql);
  }
}

export async function resetWriterAuthorityState(client: pg.Client): Promise<void> {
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