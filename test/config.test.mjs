import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.mjs";

const base = { GITHUB_OWNER: "octocat", GITHUB_REPO: "hello-world", GITHUB_TOKEN: "t" };

test("applies defaults for optional settings", () => {
  const config = loadConfig(base);
  assert.equal(config.owner, "octocat");
  assert.equal(config.repo, "hello-world");
  assert.equal(config.modelId, "openai:gpt-4o-mini");
  assert.equal(config.maxIssues, 50);
  assert.equal(config.pollIntervalMinutes, 60);
});

test("reads overrides from the environment", () => {
  const config = loadConfig({
    ...base,
    OMEGA_LIVE_MODEL: "openai:gpt-4o",
    MAX_ISSUES_PER_RUN: "10",
    POLL_INTERVAL_MINUTES: "15"
  });
  assert.equal(config.modelId, "openai:gpt-4o");
  assert.equal(config.maxIssues, 10);
  assert.equal(config.pollIntervalMinutes, 15);
});

test("enforces a minimum poll interval of five minutes", () => {
  assert.equal(loadConfig({ ...base, POLL_INTERVAL_MINUTES: "1" }).pollIntervalMinutes, 5);
});

test("names the missing required variable", () => {
  for (const name of ["GITHUB_OWNER", "GITHUB_REPO", "GITHUB_TOKEN"]) {
    const env = { ...base };
    delete env[name];
    assert.throws(() => loadConfig(env), new RegExp(`Missing ${name}`));
  }
});

test("rejects non-numeric or non-positive numeric settings", () => {
  assert.throws(() => loadConfig({ ...base, MAX_ISSUES_PER_RUN: "abc" }), /MAX_ISSUES_PER_RUN/);
  assert.throws(() => loadConfig({ ...base, MAX_ISSUES_PER_RUN: "0" }), /MAX_ISSUES_PER_RUN/);
  assert.throws(() => loadConfig({ ...base, POLL_INTERVAL_MINUTES: "-3" }), /POLL_INTERVAL_MINUTES/);
});
