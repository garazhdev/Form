[CmdletBinding()]
param(
    [ValidateSet('Install', 'Check', 'Remove')]
    [string]$Action = 'Install',
    [string]$Codex,
    [switch]$WithDesign
)

$ErrorActionPreference = 'Stop'
if (-not $Codex) {
    $desktop = Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($desktop) {
        $Codex = Join-Path $desktop.InstallLocation 'app\resources\codex.exe'
    }
    if (-not $Codex -or -not (Test-Path -LiteralPath $Codex)) {
        $Codex = (Get-Command codex.exe -ErrorAction Stop).Source
    }
}

function Invoke-BuildsCommand {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Executable $($Arguments -join ' ') failed ($LASTEXITCODE)"
    }
}

Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    Invoke-BuildsCommand $Codex @('--version')
    if ($Action -eq 'Remove') {
        Invoke-BuildsCommand $Codex @('plugin', 'remove', '3d-builds@local-builds')
        Invoke-BuildsCommand $Codex @('plugin', 'marketplace', 'remove', 'local-builds')
        Write-Host 'Form uninstalled. Your projects are still on this computer.'
        return
    }
    if ($Action -eq 'Install') {
        Write-Host 'Installing Form'
        Invoke-BuildsCommand 'npm.cmd' @('ci', '--ignore-scripts')
        Invoke-BuildsCommand 'npm.cmd' @('run', 'build')
        Invoke-BuildsCommand $Codex @('plugin', 'marketplace', 'add', '.')
        Invoke-BuildsCommand $Codex @('plugin', 'add', '3d-builds@local-builds')
    }
    Write-Host 'Checking Form in Codex Desktop'
    $check = @('scripts/desktop-check.mjs', $Codex)
    if ($WithDesign) { $check += '--with-design' }
    Invoke-BuildsCommand 'node.exe' $check
} finally {
    Pop-Location
}
