import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMemorySummary,
  buildReportDocument,
  countLabels,
  dailyLogName,
  reportFileName
} from "../src/report.mjs";

const items = [
  { number: 1, labels: ["bug", "priority:high"], reason: "secret reason text" },
  { number: 2, labels: ["bug", "priority:low"], reason: "another" },
  { number: 3 }
];

test("counts labels across items and tolerates missing labels", () => {
  assert.deepEqual(countLabels(items), { bug: 2, "priority:high": 1, "priority:low": 1 });
});

test("memory summary is aggregate-only", () => {
  const summary = buildMemorySummary("octocat/hello", items);
  assert.match(summary, /octocat\/hello: 3 issues/);
  assert.match(summary, /"bug":2/);
  assert.doesNotMatch(summary, /secret reason text/);
});

test("report document is marked suggestions-only", () => {
  const doc = buildReportDocument({
    repository: "octocat/hello",
    items,
    now: new Date("2026-12-20T10:00:00.000Z")
  });
  assert.equal(doc.mode, "suggestions_only");
  assert.equal(doc.issueCount, 3);
  assert.equal(doc.generatedAt, "2026-12-20T10:00:00.000Z");
});

test("file names are date-stamped and filesystem-safe", () => {
  const now = new Date("2026-12-20T10:11:12.000Z");
  assert.equal(reportFileName(now), "triage-report-2026-12-20T10-11-12.000Z.json");
  assert.equal(dailyLogName(now), "night-shift-2026-12-20.jsonl");
});
