# Night Shift — Autonomous GitHub Issue Triage

A crash-resumable overnight developer chore: an AI triage agent proposes labels and priorities for open GitHub issues, a second agent reviews the suggestions, and a validator writes a structured report. The workflow is deliberately **suggestions-only**; it never changes GitHub issue state.

## What it does

1. Fetches open issues from one configured repository (pull requests are excluded).
2. **Issue Triage Agent** suggests controlled labels, one priority, and a short evidence-based reason.
3. **Review Agent** independently checks the suggestions.
4. A deterministic validator rejects unknown issue numbers and labels, removes duplicates, and enforces a maximum of three labels and one priority.
5. Writes a timestamped JSON report and append-only JSONL activity log.
6. Saves Omega workflow checkpoints after supersteps and resumes from the latest checkpoint after a process restart.
7. Uses Omega's encrypted file memory to retain only aggregate label counts per repository; raw issue bodies are not stored in memory.

## Requirements

- Node.js **22.18 or newer** (Node 22 LTS is suitable).
- GitHub token with read-only access to Issues for the target repository.
- An OpenAI API key (or another provider supported by Omega).

## Configure

```bash
cp .env.example .env
npm install
```

Edit `.env`:

- `GITHUB_TOKEN`: fine-grained token with **Issues: Read-only** on the target repository.
- `GITHUB_OWNER`: repository owner, for example `octocat`.
- `GITHUB_REPO`: repository name, for example `hello-world`.
- `OPENAI_API_KEY`: provider key.
- `OMEGA_LIVE_MODEL`: defaults to `openai:gpt-4o-mini`.

Do not commit `.env`, API keys, or generated run data.

## Commands

```bash
npm test
npm run lint
npm start                 # one triage pass
npm start -- --resume     # resume the saved checkpoint, if present
npm run nightly           # continuous polling (default: every 60 minutes)
npm run six-hours          # bounded six-hour run for hackathon evidence
```

Set `POLL_INTERVAL_MINUTES` and `MAX_ISSUES_PER_RUN` in `.env` to tune polling and batch size. For the required bounded six-hour evidence run, use `npm run six-hours` on a machine that will remain powered and connected for at least six hours. Keep the terminal/session alive; capture the actual start/end times and generated logs. The process performs a pass immediately and then polls on the configured interval. The six-hour command exits after its requested duration and records `continuous_session_started` / `continuous_session_finished` in the JSONL log.

## Crash / restart demonstration

1. Start `npm run nightly` and wait until `runs/checkpoint.json` is created.
2. Stop the process abruptly (for example, terminate the terminal process).
3. Start `npm start -- --resume`.
4. Verify the `resume_started`, `checkpoint_saved`, and `run_finished` events in the JSONL log.

A workflow step interrupted before its completion checkpoint can be executed again on resume. The current GitHub fetch is read-only; report generation is local. Do not attach non-idempotent external side effects to this workflow without an idempotency key or durable tool journal.

## Runtime evidence

Generated runtime files are intentionally git-ignored. After the real six-hour run and restart test, copy only sanitized evidence into the submission repository. Use `runs/RUN-EVIDENCE-TEMPLATE.md` to record exact times, environment, Omega version, restart details, processed issue count, and log/report paths. Never fabricate, backdate, or commit credentials.

## GitHub Actions and SonarQube Cloud

The Quality workflow runs a syntax check, lint and the unit tests with a coverage report (`npm run test:coverage`) on pushes and pull requests to `main`. The coverage report (`coverage/lcov.info`) is handed to SonarQube Cloud. To enable the scan, configure these repository settings:

- Actions variable `SONAR_PROJECT_KEY`
- Actions variable `SONAR_ORGANIZATION`
- Actions secret `SONAR_TOKEN`

Without the two variables, the Sonar step is skipped; a green Actions test/lint job alone is **not** proof of a passing SonarQube quality gate. When the variables are set, the scan runs with `sonar.qualitygate.wait=true`, so the workflow fails if the quality gate fails.

`src/index.mjs` is excluded from coverage (see `sonar-project.properties`): it is the CLI entry point that wires Omega agents to live GitHub and OpenAI calls. The logic it uses lives in `config`, `github`, `report`, `session` and `triage-utils`, which are unit-tested.

## Project layout

- `src/index.mjs` — entry point: Omega agents, workflow, tools, checkpoint saving.
- `src/config.mjs` — environment loading and validation.
- `src/github.mjs` — read-only GitHub client (injectable `fetch`).
- `src/triage-utils.mjs` — JSON parsing and the label/priority validator.
- `src/report.mjs` — report document, aggregate memory summary, file names.
- `src/session.mjs` — CLI flags and the continuous / six-hour polling loop.

## Agent roles

- **Issue Triage Agent:** classifies issues and proposes priority/labels.
- **Review Agent:** independently checks the proposals against the original issue content.
- **Validator:** deterministic allow-list and issue-ID checks before a report is written.

## Safety

The GitHub token only needs read access to Issues. The application does not add labels, close issues, assign users, or post comments. Review suggestions and apply any changes manually.

## Omega references

- Cookbook 39 — crash-safe workflow and checkpoint resume: https://docs.futureagi.com/docs/omega/cookbook/39-crash-safe-workflow/
- Cookbook 41 — nightly scheduled agent patterns: https://docs.futureagi.com/docs/omega/cookbook/41-nightly-scheduled-agent
- Omega core reference: https://docs.futureagi.com/docs/omega/reference/core/
