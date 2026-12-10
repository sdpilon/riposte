import type { SQL } from "drizzle-orm";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDatabaseUrl, getDbDriver } from "@/lib/config/env";
import * as schema from "./schema";

/**
 * Two drivers behind one client, chosen by `DB_DRIVER` (specs/003's D1):
 *
 * - `neon` (default) is Neon's HTTP driver, not a pooled TCP client — a better
 *   fit for short-lived serverless function invocations than `pg`'s connection
 *   pooling (see specs/001-account-progress-sweep/research.md, "Database /
 *   query layer"), and unchanged for the Vercel deployment.
 * - `postgres` is `postgres.js` over a TCP pool — what a self-hosted instance
 *   actually wants, since it's one long-lived process.
 *
 * Both adapters build the same Drizzle query builder, so `schema.ts` and every
 * query stay driver-agnostic. The one thing that isn't is `execute()`'s result
 * shape, which is why it is not on the exported surface and callers use
 * `executeRows()` instead.
 */
type NeonDb = NeonHttpDatabase<typeof schema>;
type PostgresDb = PostgresJsDatabase<typeof schema>;

/** What app code may use. `execute` is deliberately excluded — see above. */
export type DrizzleDb = Pick<NeonDb, "select" | "insert" | "update">;

/**
 * `postgres.js` options. `prepare: false` keeps a pooled connection string
 * working (Neon's pooler, PgBouncer, …) — the shape a self-hoster on a managed
 * Postgres is likely to hand us — at the cost of server-side prepared
 * statements, which a single-user instance has no use for.
 */
const POSTGRES_OPTIONS = { max: 10, prepare: false } as const;

export function createNeonDb(url: string): NeonDb {
  return drizzleNeon(neon(url), { schema });
}

export function createPostgresDb(url: string): PostgresDb {
  return drizzlePostgres(postgres(url, POSTGRES_OPTIONS), { schema });
}

let cached: NeonDb | PostgresDb | undefined;

// Lazy: constructed on first actual query, not on module import. Importing
// this module (e.g. transitively, for a type or an unrelated pure function
// in the same file tree) must not require DATABASE_URL to be set — only
// running a real query does.
function getClient(): NeonDb | PostgresDb {
  if (!cached) {
    const url = getDatabaseUrl();
    cached =
      getDbDriver() === "postgres" ? createPostgresDb(url) : createNeonDb(url);
  }
  return cached;
}

function getDb(): DrizzleDb {
  // The adapters' builders are behaviorally identical for select/insert/
  // update; the only structural difference is a phantom query-result type
  // (neon-http's `{ rows }` vs postgres.js's row array), which is exactly
  // what `executeRows` normalizes below.
  return getClient() as unknown as DrizzleDb;
}

export const db: DrizzleDb = new Proxy({} as DrizzleDb, {
  get(_target, prop, receiver) {
    return Reflect.get(getDb(), prop, receiver);
  },
});

/**
 * Runs a raw SQL query and returns its rows regardless of driver.
 *
 * `drizzle.execute()` is the one place the two adapters don't agree: the
 * neon-http driver resolves to `{ rows }`, `postgres.js` to the row array
 * itself. Keeping that difference here means no caller has to know which
 * driver is in use.
 */
export async function executeRows<T>(query: SQL): Promise<T[]> {
  return rowsOf<T>(await getClient().execute(query));
}

/** Exported for direct testing — pure, and the reason `executeRows` exists. */
export function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];

  const rows = (result as { rows?: unknown } | null)?.rows;
  if (Array.isArray(rows)) return rows as T[];

  throw new Error(
    "Unexpected result shape from the database driver: no row array found",
  );
}
