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

$PnpmCmd = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
$NpmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue

function Invoke-WebPkg {
    param([string[]]$ArgsList)
    if ($PnpmCmd) {
        & $PnpmCmd.Source @ArgsList
    } elseif ($NpmCmd) {
        $sub = $ArgsList[0]
        $rest = if ($ArgsList.Length -gt 1) { $ArgsList[1..($ArgsList.Length - 1)] } else { @() }
        if ($sub -eq "install") {
            & npx.cmd --yes pnpm install @rest
        } elseif ($sub -eq "test") {
            & $NpmCmd.Source test -- @rest
        } else {
            & $NpmCmd.Source run $sub -- @rest
        }
    } else {
        throw "Neither pnpm.cmd nor npm.cmd was found in PATH."
    }
}

function Ensure-Env {
    if (-not (Test-Path (Join-Path $Root ".env"))) {
        Copy-Item (Join-Path $Root ".env.example") (Join-Path $Root ".env")
    }
}

function Stop-ProcTree($proc) {
    if ($proc -and -not $proc.HasExited) {
        & taskkill /T /F /PID $proc.Id 2>$null | Out-Null
    }
}

switch ($Task) {
    "install" {
        if (-not $UvExe -or -not (Test-Path $UvExe)) {
            if (-not (Test-Path $VenvPython)) {
                python -m venv (Join-Path $Root ".venv")
            }
            & $VenvPython -m pip install --upgrade pip uv
            $UvExe = Join-Path $Root ".venv\Scripts\uv.exe"
        }
        Push-Location (Join-Path $Root "apps\api")
        & $UvExe sync
        Pop-Location
        Push-Location (Join-Path $Root "apps\web")
        Invoke-WebPkg @("install")
        Pop-Location
    }
    "api" {
        Ensure-Env
        Push-Location (Join-Path $Root "apps\api")
        & $ApiVenvPython -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
        Pop-Location
    }
    "web" {
        Ensure-Env
        Push-Location (Join-Path $Root "apps\web")
        Invoke-WebPkg @("dev", "--port", "3000")
        Pop-Location
    }
    "dev" {
        Ensure-Env
        $apiProc = Start-Process -FilePath $ApiVenvPython -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory (Join-Path $Root "apps\api") -PassThru -NoNewWindow
        try {
            Push-Location (Join-Path $Root "apps\web")
            Invoke-WebPkg @("dev", "--port", "3000")
            Pop-Location
        } finally {
            Stop-ProcTree $apiProc
        }
    }
    "prod" {
        Ensure-Env
        $buildId = Join-Path $Root "apps\web\.next\BUILD_ID"
        if (-not (Test-Path $buildId)) {
            Push-Location (Join-Path $Root "apps\web")
            Invoke-WebPkg @("build")
            if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
            Pop-Location
        }
        $apiProc = Start-Process -FilePath $ApiVenvPython -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory (Join-Path $Root "apps\api") -PassThru -NoNewWindow
        try {
            Push-Location (Join-Path $Root "apps\web")
            Invoke-WebPkg @("start", "--port", "3000")
            Pop-Location
        } finally {
            Stop-ProcTree $apiProc
        }
    }
    "test" {
        Ensure-Env
        Push-Location (Join-Path $Root "apps\api")
        & $UvExe run pytest -q
        if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
        Pop-Location
        Push-Location (Join-Path $Root "apps\web")
        Invoke-WebPkg @("test")
        if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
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
