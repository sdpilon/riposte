/**
 * Next.js calls `register()` once per server instance, before it serves the
 * first request. Two self-host startup steps live here, both opt-in so the
 * Vercel deployment is unaffected:
 *
 * - apply pending migrations (`RUN_MIGRATIONS_ON_START=1`)
 * - drive in-progress runs without an external cron
 *   (`ADVANCE_INTERVAL_SECONDS`)
 *
 * See specs/003-self-host-packaging/plan.md (D3, D4).
 */
export async function register(): Promise<void> {
  // Middleware/edge instances have neither a TCP pool nor a long-lived
  // process; both steps below are Node-runtime-only.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Next instantiates server code during `next build` as well in some
  // configurations; a repeating timer must not be started there.
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  try {
    if (process.env.RUN_MIGRATIONS_ON_START === "1") {
      const { runMigrations } = await import("@/lib/db/migrate");
      await runMigrations();
    }

    const { startAdvanceScheduler } = await import("@/lib/runs/advance-loop");
    startAdvanceScheduler();
  } catch (error) {
    // Next logs a failed instrumentation hook but keeps the process alive, and
    // every request then answers 500 — a container that looks up while serving
    // nothing. Exiting instead lets the restart policy retry (the database may
    // simply not be ready yet) or leaves an obviously dead container rather
    // than a quietly broken one.
    console.error("[instrumentation] startup failed:", error);
    process.exit(1);
  }
}
