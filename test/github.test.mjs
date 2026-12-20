import test from "node:test";
import assert from "node:assert/strict";
import { cleanIssues, createGithubClient, fetchOpenIssues } from "../src/github.mjs";

function fakeFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options);
  };
  return { fetchImpl, calls };
}

const okJson = (data, status = 200) => ({
  ok: true,
  status,
  json: async () => data,
  text: async () => JSON.stringify(data)
});

test("sends auth and API-version headers and returns parsed JSON", async () => {
  const { fetchImpl, calls } = fakeFetch(() => okJson({ hello: "world" }));
  const github = createGithubClient({ token: "secret", fetchImpl });
  assert.deepEqual(await github("/ping"), { hello: "world" });
  assert.equal(calls[0].url, "https://api.github.com/ping");
  assert.equal(calls[0].options.headers.Authorization, "Bearer secret");
  assert.equal(calls[0].options.headers["X-GitHub-Api-Version"], "2022-11-28");
});

test("returns null for 204 responses", async () => {
  const { fetchImpl } = fakeFetch(() => okJson(null, 204));
  const github = createGithubClient({ token: "t", fetchImpl });
  assert.equal(await github("/nothing"), null);
});

test("throws a truncated error for non-OK responses", async () => {
  const { fetchImpl } = fakeFetch(() => ({
    ok: false,
    status: 403,
    text: async () => "x".repeat(2000)
  }));
  const github = createGithubClient({ token: "t", fetchImpl });
  await assert.rejects(() => github("/forbidden"), (error) => {
    assert.match(error.message, /^GitHub API 403: x+$/);
    assert.ok(error.message.length < 600);
    return true;
  });
});

test("cleanIssues drops pull requests and trims bodies", () => {
  const cleaned = cleanIssues([
    { number: 1, title: "Bug", body: "y".repeat(6000), labels: [{ name: "bug" }], html_url: "u1" },
    { number: 2, title: "PR", body: "pr", labels: [], html_url: "u2", pull_request: {} },
    { number: 3, title: "No body", body: null, labels: undefined, html_url: "u3" }
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].body.length, 5000);
  assert.deepEqual(cleaned[0].existingLabels, ["bug"]);
  assert.equal(cleaned[1].body, "");
  assert.deepEqual(cleaned[1].existingLabels, []);
});

test("fetchOpenIssues builds a safe, capped, read-only request", async () => {
  const { fetchImpl, calls } = fakeFetch(() => okJson([
    { number: 7, title: "T", body: "b", labels: [], html_url: "u" }
  ]));
  const github = createGithubClient({ token: "t", fetchImpl });
  const issues = await fetchOpenIssues(github, { owner: "o rg", repo: "re/po", limit: 500 });
  assert.equal(issues.length, 1);
  assert.equal(calls[0].options.method, undefined);
  assert.match(calls[0].url, /\/repos\/o%20rg\/re%2Fpo\/issues\?state=open&per_page=100&/);
});
