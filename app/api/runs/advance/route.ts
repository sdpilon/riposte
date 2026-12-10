import { NextResponse } from "next/server";
import { advanceInProgressRun } from "@/lib/runs/advance-loop";

/**
 * One advance step for whichever run is in progress. Two callers: Vercel Cron
 * (see vercel.json) and, on deployments without cron, `startAdvanceScheduler`
 * — which calls the same function in-process rather than over HTTP. A GET with
 * nothing to do is a normal, cheap no-op: a fixed schedule fires whether or not
 * a run happens to be active.
 */
export async function GET() {
  const runId = await advanceInProgressRun();
  return NextResponse.json(
    runId ? { advanced: true, runId } : { advanced: false },
  );
}
