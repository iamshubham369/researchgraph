param(
    [Parameter(Position = 0)]
    [ValidateSet("install", "dev", "prod", "test", "demo", "api", "web")]
    [string]$Task = "dev"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$VenvPython = Join-Path $Root ".venv\Scripts\python.exe"
$ApiVenvPython = Join-Path $Root "apps\api\.venv\Scripts\python.exe"
$UvExe = Join-Path $Root ".venv\Scripts\uv.exe"

if (-not (Test-Path $UvExe)) {
    $cmd = Get-Command uv -ErrorAction SilentlyContinue
    if ($cmd) { $UvExe = $cmd.Source }
}

function Ensure-Env {
    if (-not (Test-Path (Join-Path $Root ".env"))) {
        Copy-Item (Join-Path $Root ".env.example") (Join-Path $Root ".env")
    }
}

switch ($Task) {
    "install" {
        if (-not (Test-Path $VenvPython)) {
            python -m venv (Join-Path $Root ".venv")
        }
        & $VenvPython -m pip install --upgrade pip uv
        Push-Location (Join-Path $Root "apps\api")
        & $UvExe sync
        Pop-Location
        Push-Location (Join-Path $Root "apps\web")
        pnpm install
        Pop-Location
    }
    "api" {
        Ensure-Env
        Push-Location (Join-Path $Root "apps\api")
        & $UvExe run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
        Pop-Location
    }
    "web" {
        Ensure-Env
        Push-Location (Join-Path $Root "apps\web")
        pnpm dev --port 3000
        Pop-Location
    }
    "dev" {
        Ensure-Env
        $apiProc = Start-Process -FilePath $UvExe -ArgumentList "run", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory (Join-Path $Root "apps\api") -PassThru -NoNewWindow
        try {
            Push-Location (Join-Path $Root "apps\web")
            pnpm dev --port 3000
            Pop-Location
        } finally {
            if ($apiProc -and -not $apiProc.HasExited) {
                Stop-Process -Id $apiProc.Id -Force
            }
        }
    }
    "prod" {
        Ensure-Env
        $apiProc = Start-Process -FilePath $UvExe -ArgumentList "run", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory (Join-Path $Root "apps\api") -PassThru -NoNewWindow
        try {
            Push-Location (Join-Path $Root "apps\web")
            pnpm start --port 3000
            Pop-Location
        } finally {
            if ($apiProc -and -not $apiProc.HasExited) {
                Stop-Process -Id $apiProc.Id -Force
            }
        }
    }
    "test" {
        Ensure-Env
        Push-Location (Join-Path $Root "apps\api")
        & $UvExe run pytest -q
        Pop-Location
        Push-Location (Join-Path $Root "apps\web")
        pnpm test
        Pop-Location
    }
    "demo" {
        Ensure-Env
        $env:DEMO_MODE = "true"
        Push-Location (Join-Path $Root "apps\api")
        & $UvExe run python -m app.demo_runner
        Pop-Location
    }
}

