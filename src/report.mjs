/** Counts how often each label appears across reviewed triage items. */
export function countLabels(items) {
  const counts = {};
  for (const item of items) {
    for (const label of item.labels || []) {
      counts[label] = (counts[label] || 0) + 1;
    }
  }
  return counts;
}

/** Aggregate-only memory text. Never includes issue titles, bodies or reasons. */
export function buildMemorySummary(workspaceId, items) {
  return `Reviewed triage summary for ${workspaceId}: ${items.length} issues. ` +
    `Label counts: ${JSON.stringify(countLabels(items))}.`;
}

export function buildReportDocument({ repository, items, now = new Date() }) {
  return {
    generatedAt: now.toISOString(),
    repository,
    mode: "suggestions_only",
    issueCount: items.length,
    items
  };
}

export function reportFileName(now = new Date()) {
  return `triage-report-${now.toISOString().replaceAll(":", "-")}.json`;
}

export function dailyLogName(now = new Date()) {
  return `night-shift-${now.toISOString().slice(0, 10)}.jsonl`;
}
