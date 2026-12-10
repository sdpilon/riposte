import { migrate as migrateNeon } from "drizzle-orm/neon-http/migrator";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { getDatabaseUrl, getDbDriver } from "@/lib/config/env";
import { createNeonDb, createPostgresDb } from "./client";

/**
 * Applies pending Drizzle migrations through whichever driver `DB_DRIVER`
 * selected. Safe to call on every boot: Drizzle records applied migrations in
 * `drizzle.__drizzle_migrations` and skips them.
 *
 * The folder is resolved relative to the process's working directory — the
 * repo root in development, and the app root in the image (the Dockerfile
 * copies `lib/db/migrations` into the standalone layout for exactly this).
 */
export async function runMigrations(): Promise<void> {
  const url = getDatabaseUrl();
  const config = { migrationsFolder: "lib/db/migrations" };

  if (getDbDriver() === "postgres") {
    await migratePostgres(createPostgresDb(url), config);
    return;
  }
  await migrateNeon(createNeonDb(url), config);
}
