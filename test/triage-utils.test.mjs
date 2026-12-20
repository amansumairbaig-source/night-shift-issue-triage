import test from "node:test";
import assert from "node:assert/strict";
import { parseAgentJson, validateTriage } from "../src/triage-utils.mjs";

test("parses fenced JSON from an agent", () => {
  const fence = String.fromCharCode(96).repeat(3);
  assert.deepEqual(parseAgentJson(`${fence}json\n{"items":[]}\n${fence}`), { items: [] });
});

test("rejects malformed agent output", () => {
  assert.throws(() => parseAgentJson("not json"));
  assert.throws(() => parseAgentJson('{"wrong":[]}'));
});

test("keeps only known issues and approved labels", () => {
  const result = validateTriage({
    items: [
      { number: 12, labels: ["bug", "priority:high", "malicious-label"], reason: "Crash on launch" },
      { number: 12, labels: ["feature"], reason: "duplicate" },
      { number: 99, labels: ["bug"], reason: "unknown issue" }
    ]
  }, [12]);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].labels, ["bug", "priority:high"]);
});

test("adds a safe default priority and caps labels", () => {
  const result = validateTriage({
    items: [{ number: 4, labels: ["bug", "documentation", "security", "feature"] }]
  }, [4]);
  assert.deepEqual(result.items[0].labels, ["bug", "documentation", "priority:medium"]);
});
