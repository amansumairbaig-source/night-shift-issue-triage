import test from "node:test";
import assert from "node:assert/strict";
import { parseArgs, runContinuous } from "../src/session.mjs";

const HOUR = 3_600_000;
const MIN = 60_000;

function fakeClock(start = 0) {
  let time = start;
  return {
    now: () => time,
    sleep: async (ms) => { time += ms; }
  };
}

test("parseArgs reads flags and duration", () => {
  assert.deepEqual(parseArgs([]), { continuous: false, resume: false, durationHours: 0 });
  assert.deepEqual(parseArgs(["--resume"]), { continuous: false, resume: true, durationHours: 0 });
  assert.deepEqual(
    parseArgs(["--continuous", "--duration-hours=6"]),
    { continuous: true, resume: false, durationHours: 6 }
  );
});

test("parseArgs rejects invalid durations", () => {
  assert.throws(() => parseArgs(["--duration-hours=abc"]), /positive number/);
  assert.throws(() => parseArgs(["--duration-hours=0"]), /positive number/);
  assert.throws(() => parseArgs(["--duration-hours=-2"]), /positive number/);
});

test("six-hour session polls on the interval, then stops at the deadline", async () => {
  const clock = fakeClock();
  const events = [];
  const resumes = [];
  const result = await runContinuous({
    runOnce: async (resume) => { resumes.push(resume); },
    hasCheckpoint: () => false,
    pollIntervalMinutes: 60,
    durationHours: 6,
    log: (event) => events.push(event),
    now: clock.now,
    sleep: clock.sleep
  });
  assert.equal(result.passes, 6);
  assert.deepEqual(resumes, [false, false, false, false, false, false]);
  assert.equal(events[0], "continuous_session_started");
  assert.equal(events.at(-1), "continuous_session_finished");
  assert.equal(clock.now(), 6 * HOUR);
});

test("a failing pass is logged and the session keeps going", async () => {
  const clock = fakeClock();
  const logged = [];
  let call = 0;
  const result = await runContinuous({
    runOnce: async () => {
      call += 1;
      if (call === 1) throw new Error("GitHub API 502");
    },
    hasCheckpoint: () => false,
    pollIntervalMinutes: 30,
    durationHours: 1.5,
    log: (event, details) => logged.push({ event, ...details }),
    now: clock.now,
    sleep: clock.sleep
  });
  assert.equal(result.passes, 2);
  assert.deepEqual(logged.find((entry) => entry.event === "run_error"), {
    event: "run_error",
    message: "GitHub API 502"
  });
});

test("passes the checkpoint state so a restart resumes", async () => {
  const clock = fakeClock();
  const resumes = [];
  await runContinuous({
    runOnce: async (resume) => { resumes.push(resume); },
    hasCheckpoint: () => true,
    pollIntervalMinutes: 5,
    durationHours: 10 / 60,
    log: () => {},
    now: clock.now,
    sleep: clock.sleep
  });
  assert.deepEqual(resumes, [true, true]);
  assert.equal(clock.now(), 10 * MIN);
});

test("sleeps only the remaining time at the end of the window", async () => {
  const clock = fakeClock();
  const naps = [];
  await runContinuous({
    runOnce: async () => {},
    hasCheckpoint: () => false,
    pollIntervalMinutes: 60,
    durationHours: 1.25,
    log: () => {},
    now: clock.now,
    sleep: async (ms) => { naps.push(ms); await clock.sleep(ms); }
  });
  assert.deepEqual(naps, [60 * MIN, 15 * MIN]);
});
