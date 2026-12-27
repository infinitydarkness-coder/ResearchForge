$ErrorActionPreference = 'Stop'
function Invoke-CheckedCommand([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program $Arguments failed ($LASTEXITCODE)" }
}

Push-Location "$PSScriptRoot/../backend"
try {
    Invoke-CheckedCommand uv @('lock','--check','--offline','--cache-dir','.venv/uv-cache')
    Invoke-CheckedCommand .\.venv\Scripts\ruff.exe @('check','.')
    Invoke-CheckedCommand .\.venv\Scripts\python.exe @('-m','pytest','-q')
} finally { Pop-Location }

Push-Location "$PSScriptRoot/../frontend"
try {
    Invoke-CheckedCommand npm.cmd @('ls','--depth=0')
    Invoke-CheckedCommand node @('--test','tests/rls.mjs')
    foreach ($task in 'lint','typecheck','test','build') {
        Invoke-CheckedCommand npm.cmd @('run',$task)
    }
} finally { Pop-Location }
