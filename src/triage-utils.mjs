export const ALLOWED_LABELS = new Set([
  "bug", "feature", "documentation", "question", "security", "performance",
  "good-first-issue", "needs-info",
  "priority:high", "priority:medium", "priority:low"
]);

export function parseAgentJson(value) {
  if (typeof value !== "string") {
    if (value && typeof value === "object") return value;
    throw new TypeError("Agent response must be JSON text or an object");
  }
  const cleaned = value.trim()
    .replace(/^\x60\x60\x60(?:json)?\s*/i, "")
    .replace(/\s*\x60\x60\x60$/, "");
  const parsed = JSON.parse(cleaned);
  if (!parsed || !Array.isArray(parsed.items)) {
    throw new Error('Agent response must have the shape {"items": []}');
  }
  return parsed;
}

export function validateTriage(value, knownIssueNumbers = []) {
  const parsed = parseAgentJson(value);
  const known = new Set(knownIssueNumbers);
  const seen = new Set();
  const items = [];

  for (const item of parsed.items) {
    if (!Number.isInteger(item.number) || item.number <= 0) continue;
    if (known.size && !known.has(item.number)) continue;
    if (seen.has(item.number)) continue;
    seen.add(item.number);

    const labels = [...new Set(
      (Array.isArray(item.labels) ? item.labels : [])
        .filter((label) => typeof label === "string" && ALLOWED_LABELS.has(label))
    )].slice(0, 3);

    const priorities = labels.filter((label) => label.startsWith("priority:"));
    const nonPriority = labels.filter((label) => !label.startsWith("priority:"));
    const priority = priorities[0] || "priority:medium";
    const safeLabels = [...nonPriority.slice(0, 2), priority];

    items.push({
      number: item.number,
      labels: safeLabels,
      reason: typeof item.reason === "string" ? item.reason.slice(0, 500) : "No reason supplied."
    });
  }
  return { items };
}
