import "dotenv/config";
import { parseAgentJson, validateTriage } from "./triage-utils.mjs";
import { loadConfig } from "./config.mjs";
import { createGithubClient, fetchOpenIssues } from "./github.mjs";
import { buildMemorySummary, buildReportDocument, dailyLogName, reportFileName } from "./report.mjs";
import { parseArgs, runContinuous } from "./session.mjs";
import { FileMemoryStore } from "@future-agi/omega-memory";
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
const OMEGA_HOME = join(process.cwd(), ".omega");
mkdirSync(OMEGA_HOME, { recursive: true });
const memoryStore = new FileMemoryStore(join(OMEGA_HOME, "triage-memory.json"), { lexical: true });
const CHECKPOINT = join(RUNS, "checkpoint.json");

const { owner, repo, token, modelId, maxIssues, pollIntervalMinutes } = loadConfig();
const github = createGithubClient({ token });

function log(event, details = {}) {
  mkdirSync(RUNS, { recursive: true });
  // The file name is computed per event so a run that crosses midnight rolls to the next day's log.
  appendFileSync(join(RUNS, dailyLogName()), JSON.stringify({ at: new Date().toISOString(), event, ...details }) + "\n");
  console.log(`[${new Date().toISOString()}] ${event}`);
}

function checkpointSaver() {
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    mkdirSync(RUNS, { recursive: true });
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

const listIssues = tool({
  name: "list_open_issues",
  description: "Fetch open GitHub issues, excluding pull requests, with title and body.",
  inputSchema: { owner: "string", repo: "string", limit: "number" },
  execute: async ({ owner, repo, limit }) => {
    const issues = await fetchOpenIssues(github, { owner, repo, limit });
    log("issues_fetched", { count: issues.length });
    return { issues };
  }
});

const writeReport = tool({
  name: "write_triage_report",
  description: "Validate and persist reviewed triage suggestions. Does not change GitHub.",
  inputSchema: { report: "string", issues: "array" },
  execute: async ({ report, issues }) => {
    const issueNumbers = Array.isArray(issues) ? issues.map((issue) => issue.number) : [];
    const reviewed = validateTriage(report, issueNumbers);
    const document = buildReportDocument({ repository: `${owner}/${repo}`, items: reviewed.items });
    const output = join(RUNS, reportFileName());
    writeFileSync(output, JSON.stringify(document, null, 2));
    log("report_written", { output, issueCount: document.issueCount });
    return { output, issueCount: document.issueCount };
  }
});

const recallMemory = tool({
  name: "recall_triage_memory",
  description: "Recall aggregate triage conventions previously recorded for this repository. Never returns issue bodies or personal data.",
  inputSchema: { owner: "string", repo: "string" },
  execute: async ({ owner, repo }) => {
    const workspaceId = `${owner}/${repo}`;
    const hits = await memoryStore.search({
      text: "previous issue triage label patterns and recurring repository conventions",
      scopes: ["workspace"],
      workspaceId,
      limit: 5
    });
    return { notes: hits.map((hit) => hit.record.content) };
  }
});

const rememberMemory = tool({
  name: "remember_triage_memory",
  description: "Persist only aggregate label counts from a reviewed triage report for future runs.",
  inputSchema: { owner: "string", repo: "string", report: "string" },
  execute: async ({ owner, repo, report }) => {
    const parsed = parseAgentJson(report);
    const workspaceId = `${owner}/${repo}`;
    const saved = await memoryStore.put({
      scope: "workspace",
      workspaceId,
      content: buildMemorySummary(workspaceId, parsed.items),
      tags: ["github-triage", "aggregate-summary"],
      importance: 0.35
    });
    log("memory_saved", { workspaceId, memoryId: saved.id });
    return { saved: true, memoryId: saved.id };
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
    id: "night-shift-github-triage-v2",
    name: "Night Shift GitHub Issue Triage",
    steps: [
      inputStep(),
      toolStep("recall_memory", "recall_triage_memory", {
        arguments: { owner: "{{input.owner}}", repo: "{{input.repo}}" }
      }),
      toolStep("fetch_issues", "list_open_issues", {
        arguments: { owner: "{{input.owner}}", repo: "{{input.repo}}", limit: "{{input.limit}}" },
        retry: { maxAttempts: 3, backoffMs: 1500 }
      }),
      agentStep("triage", triageAgent, {
        input: "Triage these open GitHub issues. Return only the required JSON. Prior aggregate repository context (use only as weak guidance, never as evidence about a specific issue): {{nodes.recall_memory.content.notes}}. Issues: {{nodes.fetch_issues.content.issues}}"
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
      toolStep("remember_memory", "remember_triage_memory", {
        arguments: {
          owner: "{{input.owner}}",
          repo: "{{input.repo}}",
          report: "{{nodes.review.content}}"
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
  tools.register(recallMemory);
  tools.register(rememberMemory);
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

const args = parseArgs(process.argv.slice(2));
if (args.continuous) {
  await runContinuous({
    runOnce,
    hasCheckpoint: () => existsSync(CHECKPOINT),
    pollIntervalMinutes,
    durationHours: args.durationHours,
    log
  });
} else {
  await runOnce(args.resume);
}
