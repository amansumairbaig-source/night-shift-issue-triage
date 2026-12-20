# One-step helper for Windows PowerShell.
# Run from anywhere with:
#   powershell -ExecutionPolicy Bypass -File scripts\run-hackathon.ps1
# It asks for your keys, writes them to a private .env file (never committed),
# installs, tests, runs one pass, then starts the real six-hour run.

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

function Fail($message) {
    Write-Host ""
    Write-Host "STOP: $message" -ForegroundColor Red
    exit 1
}

function Step($message) {
    Write-Host ""
    Write-Host "=== $message ===" -ForegroundColor Cyan
}

Step "1/6 Checking Node.js"
try {
    $nodeVersion = [version](node -v).TrimStart("v")
} catch {
    Fail "Node.js is not installed. Install the LTS version from https://nodejs.org, then run this script again."
}
if ($nodeVersion -lt [version]"22.18.0") {
    Fail "Node.js $nodeVersion is too old. Install Node.js 22 LTS from https://nodejs.org and run this script again."
}
Write-Host "Node.js $nodeVersion is OK"

Step "2/6 Your keys (saved only in the private .env file on this laptop)"
if (Test-Path ".env") {
    $reuse = Read-Host ".env already exists. Keep it? (Y/n)"
    $writeEnv = ($reuse -eq "n" -or $reuse -eq "N")
} else {
    $writeEnv = $true
}
if ($writeEnv) {
    Write-Host "GitHub token: create one at https://github.com/settings/personal-access-tokens/new"
    Write-Host "  (pick the repo to triage, set Issues = Read-only)"
    $githubToken = Read-Host "GitHub token"
    $githubOwner = Read-Host "Owner of the repo to triage (example: amansumairbaig-source)"
    $githubRepo = Read-Host "Name of the repo to triage"
    Write-Host "OpenAI key: create one at https://platform.openai.com/api-keys"
    $openAiKey = Read-Host "OpenAI API key"
    if (-not ($githubToken -and $githubOwner -and $githubRepo -and $openAiKey)) {
        Fail "Every answer is required. Run the script again."
    }
    $envText = @"
GITHUB_TOKEN=$githubToken
GITHUB_OWNER=$githubOwner
GITHUB_REPO=$githubRepo
OMEGA_LIVE_MODEL=openai:gpt-4o-mini
OPENAI_API_KEY=$openAiKey
POLL_INTERVAL_MINUTES=60
MAX_ISSUES_PER_RUN=50
"@
    Set-Content -Path ".env" -Value $envText -Encoding ascii
    Write-Host ".env saved"
}

Step "3/6 Keeping this laptop awake while plugged in"
try {
    powercfg /change standby-timeout-ac 0
    powercfg /change monitor-timeout-ac 0
    Write-Host "Sleep is off while plugged in. Keep the charger connected."
} catch {
    Write-Host "Could not change power settings. Turn sleep off manually in Settings > System > Power." -ForegroundColor Yellow
}

Step "4/6 Installing and testing"
npm ci
if ($LASTEXITCODE -ne 0) { Fail "npm ci failed. Copy the red error above and send it to Claude." }
npm test
if ($LASTEXITCODE -ne 0) { Fail "Tests failed. Copy the error above and send it to Claude." }

Step "5/6 One real pass (checks your keys work)"
npm start
if ($LASTEXITCODE -ne 0) { Fail "The test pass failed. Usually a wrong key or repo name. Copy the error above and send it to Claude." }
Write-Host "One pass worked. A report is in the runs folder."

Step "6/6 Six-hour run"
Write-Host "This keeps running for 6 hours. Do NOT close this window or let the laptop sleep."
Write-Host "Start time: $(Get-Date -Format o)  (write this down for your evidence file)"
$go = Read-Host "Press Enter to start the six-hour run (or type n to stop here)"
if ($go -eq "n" -or $go -eq "N") { exit 0 }
npm run six-hours
Write-Host ""
Write-Host "Six-hour run finished at $(Get-Date -Format o). Logs are in the runs folder." -ForegroundColor Green
