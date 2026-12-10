/**
 * Central place to read operator-supplied configuration (Constitution
 * Principle VIII: credentials belong to the operator, supplied at runtime).
 * Nothing in this module holds a credential on anyone's behalf — it only
 * reads what the process was started with.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getDatabaseUrl(): string {
  return required("DATABASE_URL");
}

/**
 * Which Postgres driver `lib/db/client.ts` constructs. Default is the Neon
 * HTTP driver, which is what the Vercel deployment needs (per-invocation
 * serverless calls can't hold a TCP pool); a self-hosted instance runs as one
 * long-lived process, so it wants a plain TCP pool instead. See
 * specs/003-self-host-packaging/plan.md (D1).
 */
export type DbDriver = "neon" | "postgres";

export function getDbDriver(): DbDriver {
  const raw = process.env.DB_DRIVER?.trim().toLowerCase();
  if (!raw) return "neon";
  if (raw !== "neon" && raw !== "postgres") {
    throw new Error(`DB_DRIVER must be "neon" or "postgres" (got "${raw}")`);
  }
  return raw;
}

/**
 * Whether to apply pending migrations when the server boots. Off by default:
 * on Vercel migrations are applied out of band (`pnpm db:migrate`), and the
 * packaged stack sets this instead so a self-hoster needs no manual step.
 */
export function shouldRunMigrationsOnStart(): boolean {
  return process.env.RUN_MIGRATIONS_ON_START === "1";
}

/**
 * How often the in-app scheduler looks for an in-progress run, in seconds.
 * Unset means no scheduler at all — the deployment is expected to drive
 * `/api/runs/advance` itself (which is what Vercel Cron does). Anything set
 * must be a positive number of seconds; a zero or negative interval would
 * spin the loop against the database.
 */
export function getAdvanceIntervalSeconds(): number | null {
  const raw = process.env.ADVANCE_INTERVAL_SECONDS?.trim();
  if (!raw) return null;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(
      `ADVANCE_INTERVAL_SECONDS must be a positive number of seconds (got "${raw}")`,
    );
  }
  return seconds;
}

export function getGitHubToken(): string {
  return required("GITHUB_TOKEN");
}

export type LlmProviderName = "openai" | "anthropic" | "openai-compatible";

export interface LlmConfig {
  provider: LlmProviderName;
  model: string;
  apiKey: string;
  /** Only meaningful for "openai-compatible" (e.g. a self-hosted server). */
  baseUrl?: string;
}

/**
 * Reads the operator's chosen LLM provider/model/credential. Which vendor
 * is used is a config decision, never a code-level one (Constitution
 * Principle VII, NON-NEGOTIABLE) — see lib/assessment/provider.ts, which is
 * the only module that turns this config into an actual SDK provider
 * instance.
 */
export function getLlmConfig(): LlmConfig {
  const provider = required("LLM_PROVIDER") as LlmProviderName;
  const model = required("LLM_MODEL");
  const apiKey = required("LLM_API_KEY");
  const baseUrl = process.env.LLM_BASE_URL;

  if (provider === "openai-compatible" && !baseUrl) {
    throw new Error(
      "LLM_BASE_URL is required when LLM_PROVIDER=openai-compatible",
    );
  }

  return { provider, model, apiKey, baseUrl };
}
