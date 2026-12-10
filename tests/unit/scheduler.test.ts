import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The in-app advance loop replaces Vercel Cron on deployments that don't have
 * one (specs/003-self-host-packaging/plan.md, D3). What matters here is the
 * gating: it does nothing unless configured, and a failing tick doesn't end
 * the loop.
 */

const advanceRunMock = vi.fn();
const selectMock = vi.fn();

vi.mock("@/lib/runs/runner", () => ({
  advanceRun: (...args: unknown[]) => advanceRunMock(...args),
}));

vi.mock("@/lib/db/client", () => ({
  db: { select: (...args: unknown[]) => selectMock(...args) },
}));

function chainable<T>(getRows: () => T[]) {
  const handler: ProxyHandler<object> = {
    get(_target, prop) {
      if (prop === "then") {
        return (resolve: (value: T[]) => void) => resolve(getRows());
      }
      return () => new Proxy({}, handler);
    },
  };
  return new Proxy({}, handler);
}

async function loadLoop() {
  vi.resetModules();
  return await import("@/lib/runs/advance-loop");
}

describe("advance loop", () => {
  const originalInterval = process.env.ADVANCE_INTERVAL_SECONDS;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    advanceRunMock.mockReset();
    selectMock.mockReset();
    selectMock.mockReturnValue(chainable(() => [{ id: "run-1" }]));
    delete process.env.ADVANCE_INTERVAL_SECONDS;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalInterval === undefined)
      delete process.env.ADVANCE_INTERVAL_SECONDS;
    else process.env.ADVANCE_INTERVAL_SECONDS = originalInterval;
  });

  it("does nothing when no interval is configured", async () => {
    const { startAdvanceScheduler } = await loadLoop();
    startAdvanceScheduler();

    await vi.advanceTimersByTimeAsync(60_000);

    expect(selectMock).not.toHaveBeenCalled();
    expect(advanceRunMock).not.toHaveBeenCalled();
  });

  it("advances an in-progress run once per interval", async () => {
    process.env.ADVANCE_INTERVAL_SECONDS = "5";
    const { startAdvanceScheduler } = await loadLoop();
    startAdvanceScheduler();

    await vi.advanceTimersByTimeAsync(5_000);
    expect(advanceRunMock).toHaveBeenCalledTimes(1);
    expect(advanceRunMock).toHaveBeenCalledWith("run-1");

    await vi.advanceTimersByTimeAsync(5_000);
    expect(advanceRunMock).toHaveBeenCalledTimes(2);
  });

  it("keeps polling after a tick fails", async () => {
    process.env.ADVANCE_INTERVAL_SECONDS = "5";
    advanceRunMock.mockRejectedValueOnce(new Error("GitHub is down"));
    const { startAdvanceScheduler } = await loadLoop();
    startAdvanceScheduler();

    await vi.advanceTimersByTimeAsync(5_000);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(advanceRunMock).toHaveBeenCalledTimes(2);
  });

  it("does nothing when no run is in progress", async () => {
    process.env.ADVANCE_INTERVAL_SECONDS = "5";
    selectMock.mockReturnValue(chainable(() => []));
    const { startAdvanceScheduler } = await loadLoop();
    startAdvanceScheduler();

    await vi.advanceTimersByTimeAsync(5_000);

    expect(selectMock).toHaveBeenCalled();
    expect(advanceRunMock).not.toHaveBeenCalled();
  });
});
