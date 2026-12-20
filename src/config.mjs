const DEFAULT_MODEL = "openai:gpt-4o-mini";
const MIN_POLL_MINUTES = 5;

function requiredValue(env, name) {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Copy .env.example to .env and configure it.`);
  }
  return value;
}

function positiveNumber(raw, fallback, name) {
  const value = Number(raw ?? fallback);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

export function loadConfig(env = process.env) {
  return {
    owner: requiredValue(env, "GITHUB_OWNER"),
    repo: requiredValue(env, "GITHUB_REPO"),
    token: requiredValue(env, "GITHUB_TOKEN"),
    modelId: env.OMEGA_LIVE_MODEL || DEFAULT_MODEL,
    maxIssues: Math.floor(positiveNumber(env.MAX_ISSUES_PER_RUN, 50, "MAX_ISSUES_PER_RUN")),
    pollIntervalMinutes: Math.max(
      MIN_POLL_MINUTES,
      positiveNumber(env.POLL_INTERVAL_MINUTES, 60, "POLL_INTERVAL_MINUTES")
    )
  };
}
