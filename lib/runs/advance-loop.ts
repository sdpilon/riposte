import { eq } from "drizzle-orm";
import { getAdvanceIntervalSeconds } from "@/lib/config/env";
import { db } from "@/lib/db/client";
import { runs } from "@/lib/db/schema";
import { advanceRun } from "@/lib/runs/runner";

/**
 * Advances whichever run is currently in progress, once. Returns the run id,
 * or `null` when nothing is in progress — the cheap no-op case a fixed
 * schedule hits most of the time.
 */
export async function advanceInProgressRun(): Promise<string | null> {
  const [inProgress] = await db
    .select({ id: runs.id })
    .from(runs)
    .where(eq(runs.status, "in_progress"))
    .limit(1);

  if (!inProgress) return null;

  await advanceRun(inProgress.id);
  return inProgress.id;
}

let started = false;

/**
 * Drives runs from inside the app, once every `ADVANCE_INTERVAL_SECONDS`.
 *
 * Vercel Cron calls `/api/runs/advance` instead (vercel.json), which is why
 * this is opt-in rather than always on: a serverless function must not hold a
 * timer. Any other deployment — the packaged Docker stack, or plain
 * `pnpm dev` — has no cron to rely on, so it sets the interval and gets the
 * same behavior from the process that's already running.
 *
 * Ticks are chained rather than set on a fixed interval so a slow tick (each
 * `advanceRun` does up to 8s of work) delays the next one instead of
 * overlapping it.
 */
export function startAdvanceScheduler(): void {
  const intervalSeconds = getAdvanceIntervalSeconds();
  if (intervalSeconds === null || started) return;
  started = true;
  scheduleNext(intervalSeconds);
}

function scheduleNext(intervalSeconds: number): void {
  setTimeout(() => {
    void tick(intervalSeconds);
  }, intervalSeconds * 1000);
}

async function tick(intervalSeconds: number): Promise<void> {
  try {
    await advanceInProgressRun();
  } catch (error) {
    // A bad tick (GitHub down, database blip) must not end the loop — the
    // run stays in progress and the next tick retries it.
    console.error("[advance-scheduler]", error);
  } finally {
    scheduleNext(intervalSeconds);
  }
}
