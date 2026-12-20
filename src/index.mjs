import "dotenv/config";
import { validateTriage } from "./triage-utils.mjs";
import { mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
  createProviderFromModel
} from "@future-agi/omega-core";

const RUNS = join(process.cwd(), "runs");
const CHECKPOINT = join(RUNS, "checkpoint.json");
const LOG = join(RUNS, `night-shift-${new Date().toISOString().slice(0, 10)}.jsonl`);

function log(event, details = {}) {
  mkdirSync(RUNS, { recursive: true });
  appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), event, ...details }) + "\n");
  console.log(`[${new Date().toISOString()}] ${event}`);
}

function checkpointSaver() {
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    const tmp = `${CHECKPOINT}.tmp`;
    writeFileSync(tmp, JSON.stringify({
      workflowRunId: event.workflowRunId,
      checkpoint: event.checkpoint
    }, null, 2));
    renameSync(tmp, CHECKPOINT);
    log("checkpoint_saved", {
      phase: event.checkpoint.phase,
      superstep: event.checkpoint.superstep,
      completed: event.checkpoint.completedNodeIds,
      next: event.checkpoint.nextNodeIds
    });
  };
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Copy .env.example to .env and configure it.`);
  return value;
}

const owner = required("GITHUB_OWNER");
const repo = required("GITHUB_REPO");
const token = required("GITHUB_TOKEN");
const modelId = process.env.OMEGA_LIVE_MODEL || "openai:gpt-4o-mini";
const maxIssues = Number(process.env.MAX_ISSUES_PER_RUN || 50);

async function github(path, options = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub API ${response.status}: ${body.slice(0, 500)}`);
  }
  return response.status === 204 ? null : response.json();
}

const listIssues = tool({
  name: "list_open_issues",
  description: "Fetch open GitHub issues, excluding pull requests, with title and body.",
  inputSchema: { owner: "string", repo: "string", limit: "number" },
  execute: async ({ owner, repo, limit }) => {
    const issues = await github(`/repos/${owner}/${repo}/issues?state=open&per_page=${Math.min(limit, 100)}&sort=created&direction=asc`);
    const clean = issues.filter((item) => !item.pull_request).map((item) => ({
      number: item.number,
      title: item.title,
      body: (item.body || "").slice(0, 5000),
      existingLabels: item.labels.map((label) => label.name),
      url: item.html_url
    }));
    log("issues_fetched", { count: clean.length });
    return { issues: clean };
  }
});

const writeReport = tool({
  name: "write_triage_report",
  description: "Validate and persist reviewed triage suggestions. Does not change GitHub.",
  inputSchema: { report: "string", issues: "array" },
  execute: async ({ report, issues }) => {
    const issueNumbers = Array.isArray(issues) ? issues.map((issue) => issue.number) : [];
    const reviewed = validateTriage(report, issueNumbers);
    const document = {
      generatedAt: new Date().toISOString(),
      repository: `${owner}/${repo}`,
      mode: "suggestions_only",
      issueCount: reviewed.items.length,
      items: reviewed.items
    };
    const output = join(RUNS, `triage-report-${new Date().toISOString().replaceAll(":", "-")}.json`);
    writeFileSync(output, JSON.stringify(document, null, 2));
    log("report_written", { output, issueCount: document.issueCount });
    return { output, issueCount: document.issueCount };
  }
});

const triageAgent = {
  id: "issue-triage-agent",
  name: "Issue Triage Agent",
  instructions: [
    "You are a careful GitHub issue triager.",
    "For each issue, propose 1-3 labels from this controlled vocabulary:",
    "bug, feature, documentation, question, security, performance, good-first-issue, needs-info, priority:high, priority:medium, priority:low.",
    "Choose one priority label. Do not invent facts. If evidence is insufficient, include needs-info.",
    "Return ONLY valid JSON: {\"items\":[{\"number\":123,\"labels\":[\"bug\",\"priority:medium\"],\"reason\":\"short evidence-based reason\"}]}.",
    "Never suggest closing an issue."
  ].join(" "),
  model: modelId,
  tools: []
};

const reviewerAgent = {
  id: "triage-review-agent",
  name: "Triage Review Agent",
  instructions: [
    "You are the independent reviewer for a GitHub issue triage queue.",
    "Check each proposed label against the allowed vocabulary and the issue evidence.",
    "Remove unsupported labels, ensure no more than 3 labels per issue, and require exactly one priority label.",
    "If evidence is unclear, use needs-info. Do not invent issue numbers.",
    "Return ONLY valid JSON in the same shape: {\"items\":[{\"number\":123,\"labels\":[...],\"reason\":\"...\"}]}.",
    "You cannot call tools or modify GitHub."
  ].join(" "),
  model: modelId,
  tools: []
};

function buildWorkflow() {
  return defineWorkflow({
    id: "night-shift-github-triage",
    name: "Night Shift GitHub Issue Triage",
    steps: [
      inputStep(),
      toolStep("fetch_issues", "list_open_issues", {
        arguments: { owner: "{{input.owner}}", repo: "{{input.repo}}", limit: "{{input.limit}}" },
        retry: { maxAttempts: 3, backoffMs: 1500 }
      }),
      agentStep("triage", triageAgent, {
        input: "Triage these open GitHub issues. Return only the required JSON. Issues: {{nodes.fetch_issues.content.issues}}"
      }),
      agentStep("review", reviewerAgent, {
        input: "Review this proposed triage against the original issue list. Return only corrected JSON. Original issues: {{nodes.fetch_issues.content.issues}}. Proposed triage: {{nodes.triage.content}}"
      }),
      toolStep("save_report", "write_triage_report", {
        arguments: {
          report: "{{nodes.review.content}}",
          issues: "{{nodes.fetch_issues.content.issues}}"
        }
      }),
      outputStep("final", {
        inputFrom: "nodes.save_report.content"
      })
    ]
  }).workflow;
}

function createRunner() {
  const tools = new ToolRegistry();
  tools.register(listIssues);
  tools.register(writeReport);
  const provider = createProviderFromModel(modelId);
  const runtime = new OmegaRuntime({
    tools,
    providers: new ProviderRegistry().register(provider)
  });
  return new AgentWorkflowRunner({
    runtime,
    agents: [triageAgent, reviewerAgent],
    onEvent: checkpointSaver()
  });
}

async function runOnce(resume = false) {
  const runner = createRunner();
  const workflow = buildWorkflow();
  const input = { owner, repo, limit: maxIssues };

  log(resume ? "resume_started" : "run_started", { owner, repo, modelId });
  let result;
  if (resume && existsSync(CHECKPOINT)) {
    const saved = JSON.parse(readFileSync(CHECKPOINT, "utf8"));
    result = await runner.resume(workflow, { input: saved.checkpoint.state.input }, {
      checkpoint: saved.checkpoint
    });
  } else {
    result = await runner.run(workflow, { input });
  }
  log("run_finished", { status: result.status, runId: result.workflowRunId || result.id });
  if (result.status === "succeeded" && existsSync(CHECKPOINT)) {
    const completed = `${CHECKPOINT}.completed-${Date.now()}`;
    renameSync(CHECKPOINT, completed);
    log("checkpoint_archived", { path: completed });
  }
  return result;
}

const args = process.argv.slice(2);
if (args.includes("--continuous")) {
  const interval = Math.max(5, Number(process.env.POLL_INTERVAL_MINUTES || 60)) * 60_000;
  const durationArg = args.find((arg) => arg.startsWith("--duration-hours="));
  const durationHours = durationArg ? Number(durationArg.split("=")[1]) : 0;
  if (durationArg && (!Number.isFinite(durationHours) || durationHours <= 0)) {
    throw new Error("--duration-hours must be a positive number");
  }
  const startedAt = Date.now();
  const deadline = durationHours ? startedAt + durationHours * 60 * 60_000 : Infinity;
  log("continuous_session_started", { durationHours: durationHours || "unbounded", intervalMinutes: interval / 60_000 });
  while (Date.now() < deadline) {
    try {
      await runOnce(existsSync(CHECKPOINT));
    } catch (error) {
      log("run_error", { message: error.message });
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(interval, remaining)));
  }
  log("continuous_session_finished", {
    durationMs: Date.now() - startedAt,
    requestedDurationHours: durationHours || null
  });
} else {
  await runOnce(args.includes("--resume"));
}
