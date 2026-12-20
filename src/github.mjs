const API_BASE = "https://api.github.com";
const MAX_PER_PAGE = 100;
const MAX_BODY_CHARS = 5000;
const MAX_ERROR_CHARS = 500;

/**
 * Minimal read-only GitHub REST client. `fetchImpl` is injectable so tests never touch the network.
 */
export function createGithubClient({ token, fetchImpl = fetch, baseUrl = API_BASE }) {
  return async function github(path, options = {}) {
    const response = await fetchImpl(`${baseUrl}${path}`, {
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
      throw new Error(`GitHub API ${response.status}: ${body.slice(0, MAX_ERROR_CHARS)}`);
    }
    return response.status === 204 ? null : response.json();
  };
}

/** Drops pull requests and trims each issue to the fields the agents need. */
export function cleanIssues(items) {
  return items
    .filter((item) => !item.pull_request)
    .map((item) => ({
      number: item.number,
      title: item.title,
      body: (item.body || "").slice(0, MAX_BODY_CHARS),
      existingLabels: (item.labels || []).map((label) => label.name),
      url: item.html_url
    }));
}

export async function fetchOpenIssues(github, { owner, repo, limit }) {
  const perPage = Math.min(limit, MAX_PER_PAGE);
  const path =
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues` +
    `?state=open&per_page=${perPage}&sort=created&direction=asc`;
  return cleanIssues(await github(path));
}
