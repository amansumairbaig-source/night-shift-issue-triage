# Hackathon completion runbook

This file separates what is already checked into the repository from evidence that must come from a real run in your environment.

## 1. Build with Tirion

Open the repository in Tirion and ask it to inspect the existing code rather than overwrite it:

> Inspect this Night Shift GitHub issue triage project. Preserve the suggestions-only safety boundary. Verify the Omega workflow against cookbook 39 checkpoint/resume and cookbook 41 recurring/nightly scheduling patterns. Check package/API compatibility, improve tests, and make only necessary changes. Do not invent run logs, Sonar results, credentials, or six-hour evidence. Explain every change and run the available tests.

Save the Tirion session/build evidence for the demo video.

## 2. Configure local credentials

Use Node.js 22.18 or newer.

PowerShell:
```powershell
git clone https://github.com/amansumairbaig-source/night-shift-issue-triage.git
cd night-shift-issue-triage
Copy-Item .env.example .env
notepad .env
npm install
npm test
npm run lint
```

Linux/macOS:
```bash
git clone https://github.com/amansumairbaig-source/night-shift-issue-triage.git
cd night-shift-issue-triage
cp .env.example .env
$EDITOR .env
npm install
npm test
npm run lint
```

Set these values in the private `.env` file:
- `GITHUB_TOKEN`: fine-grained token with read-only Issues permission on the repository you want to triage.
- `GITHUB_OWNER` and `GITHUB_REPO`: the target repository (not necessarily this project repository).
- `OPENAI_API_KEY`: your model provider key.
- `OMEGA_LIVE_MODEL`: optional; default is `openai:gpt-4o-mini`.

Never paste API keys into chat, commit them, or include them in screenshots.

## 3. Run once, then run six hours

First verify a single pass:
```bash
npm start
```

Then start the bounded six-hour session:
```bash
npm run six-hours
```

Keep the machine awake and connected. The process starts a pass immediately, then repeats on the configured interval (default 60 minutes), and exits after six hours. Runtime files appear under `runs/` and are git-ignored by default. Record the exact start/end time and retain the genuine JSONL logs and report files. Do not fabricate entries in `runs/RUN-EVIDENCE-TEMPLATE.md`.

## 4. Demonstrate crash and resume

For a visible recovery demonstration:
1. Start a one-pass run with `npm start`.
2. Watch the terminal for `checkpoint_saved`; the checkpoint is saved after each completed workflow superstep.
3. While a later step is still running, terminate the Node process abruptly. On Windows, use Task Manager or `Stop-Process -Id <PID> -Force`; on Linux/macOS, use `kill -9 <PID>`.
4. Confirm `runs/checkpoint.json` still exists.
5. Restart with `npm start -- --resume`.
6. Preserve the original and resumed JSONL log lines and show the resumed run completing.

A step that was in flight at the moment of termination may be executed again. The GitHub fetch is read-only and the report is a local file, so this workflow has no GitHub write side effects.

## 5. SonarQube Cloud

1. Sign in to SonarQube Cloud and import this GitHub repository.
2. Create/identify the Sonar project and organization.
3. In GitHub repository Settings → Secrets and variables → Actions, add:
   - Secret: `SONAR_TOKEN`
   - Variable: `SONAR_PROJECT_KEY`
   - Variable: `SONAR_ORGANIZATION`
4. Push a commit to `main` or rerun the Quality workflow.
5. Verify the SonarQube Cloud Quality Gate is **Passed** and save a screenshot/link.

The workflow currently runs tests and lint successfully. The Sonar step is skipped until the two variables are configured. A green GitHub Actions job with Sonar skipped is not a Sonar quality-gate pass.

## 6. Three-minute demo outline

- 0:00–0:30 — Show Tirion inspecting/building the project and the repository.
- 0:30–1:20 — Show the two Omega agents, a real triage run, generated report and JSONL log.
- 1:20–2:05 — Show the saved checkpoint, terminate the process, restart with `--resume`, and show recovery.
- 2:05–2:35 — Show the six-hour run evidence (actual timestamps and logs) and SonarQube Cloud quality gate.
- 2:35–3:00 — Show the public repository and feedback form submission.

Do not claim a stage is complete until you have captured its real evidence.
