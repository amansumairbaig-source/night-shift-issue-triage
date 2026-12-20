const HOUR_MS = 60 * 60_000;
const MINUTE_MS = 60_000;

export function parseArgs(argv) {
  const durationArg = argv.find((arg) => arg.startsWith("--duration-hours="));
  const durationHours = durationArg ? Number(durationArg.split("=")[1]) : 0;
  if (durationArg && (!Number.isFinite(durationHours) || durationHours <= 0)) {
    throw new Error("--duration-hours must be a positive number");
  }
  return {
    continuous: argv.includes("--continuous"),
    resume: argv.includes("--resume"),
    durationHours
  };
}

/**
 * Polling loop for the nightly and six-hour modes. A failed pass is logged and retried on the
 * next interval; a leftover checkpoint makes the next pass resume instead of starting over.
 * Time, sleeping and the pass itself are injected so the loop can be tested without waiting.
 */
export async function runContinuous({
  runOnce,
  hasCheckpoint,
  pollIntervalMinutes,
  durationHours = 0,
  log,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
}) {
  const intervalMs = pollIntervalMinutes * MINUTE_MS;
  const startedAt = now();
  const deadline = durationHours ? startedAt + durationHours * HOUR_MS : Infinity;
  let passes = 0;

  log("continuous_session_started", {
    durationHours: durationHours || "unbounded",
    intervalMinutes: pollIntervalMinutes
  });

  while (now() < deadline) {
    try {
      await runOnce(hasCheckpoint());
      passes += 1;
    } catch (error) {
      log("run_error", { message: error.message });
    }
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await sleep(Math.min(intervalMs, remaining));
  }

  log("continuous_session_finished", {
    durationMs: now() - startedAt,
    requestedDurationHours: durationHours || null
  });
  return { passes };
}
