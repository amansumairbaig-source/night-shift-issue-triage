# Night Shift — Autonomous GitHub Issue Triage

An overnight, crash-resilient issue triage workflow built with Future AGI Omega. It fetches open GitHub issues, asks two agents to classify and review recommendations, validates the structured output, and writes an auditable report. The workflow is suggestions-only: it never mutates issue labels or comments.

## Requirements
- Node.js 22.18+
- A GitHub personal access token with read access to the target repository's issues
- An LLM provider key supported by Omega

## Setup
```bash
cp .env.example .env
npm install
```
Set `GITHUB_TOKEN`, `GITHUB_REPOSITORY=owner/repo`, and the provider credentials in `.env`.

## Run
```bash
npm test
npm start -- --once
npm start -- --continuous
npm start -- --resume
```
Continuous mode polls on a configurable interval. Checkpoints and append-only JSONL events are stored under `runs/`. Keep `.env` and generated runtime state private.

## Recovery and evidence
The runner persists workflow checkpoints as checkpoint events arrive. Restart with `--resume` to continue from the most recently saved checkpoint. A step interrupted before checkpoint persistence may execute again; the reporting step uses deterministic run identifiers to avoid duplicate report filenames. Capture a genuine six-hour run and a controlled process interruption/restart for the hackathon evidence. Never replace real logs with the template in `runs/RUN-EVIDENCE-TEMPLATE.md`.

## Quality
```bash
npm test
npm run lint
```
GitHub Actions runs tests and lint on pushes and pull requests. SonarQube Cloud configuration is in `sonar-project.properties`; configure `SONAR_TOKEN` as a repository secret to enable scanning.

## Agent roles
- **Issue Triage Agent:** proposes category, priority, and concise rationale.
- **Review Agent:** checks the recommendations for consistency and policy compliance.
- **Validator:** rejects malformed output, unknown issue IDs, duplicate issues, and unsupported labels.

## Safety
This project is read-only with respect to GitHub issue state. It does not add labels, close issues, assign users, or post comments. Review suggestions before applying them manually.

## Omega references
See Future AGI Omega cookbook recipes 39 (checkpoint/resume workflows) and 41 (nightly agent patterns): https://github.com/future-agi/omega
