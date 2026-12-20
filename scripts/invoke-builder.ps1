<#
.SYNOPSIS
    Wyatt launcher. Starts the builder (Codex) for the lead. Never call codex directly.

.DESCRIPTION
    Run it with the worktree (or, for a second opinion, the main checkout) as the
    current folder. Every argument is passed straight to the Codex command line tool,
    so the exact command lines live in templates/dispatch.md and nowhere else.

    It reads three values from wyatt.settings.json as committed on the remote's main
    branch (scripts/lib/settings.ps1). It never reads the worktree's own copy, which
    the builder could have changed:

      builder.codex_command      where the Codex command line tool is installed
      builder.windows_sandbox    on Windows, the Codex Windows sandbox to use:
                                 "elevated" or "unelevated"
      builder.sandbox_shell_dir  optional folder holding a PowerShell that Codex's
                                 Windows sandbox can start

    Why windows_sandbox exists: the command blocks run Codex with
    --ignore-user-config, so the owner's own Codex settings (and the MCP servers
    they list) stay out of builder runs. That file is also where Codex keeps the
    Windows sandbox choice, and without one Codex refuses every command in a
    workspace-write run. The launcher passes the value from the settings file
    instead, as a -c setting placed before the subcommand.

    Why sandbox_shell_dir exists: if Codex's Windows sandbox cannot start the
    PowerShell on PATH, a ZIP-installed PowerShell folder given here goes first on
    PATH for the Codex process only, and PATH is put back afterwards.

    Tested on Windows with PowerShell 7. Untested elsewhere.

.EXAMPLE
    Get-Content -Raw prompt.txt | pwsh -NoProfile -File invoke-builder.ps1 exec --json --model <id> --sandbox workspace-write -
#>
[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $CodexArgs
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'lib/settings.ps1')
$found = Get-WyattSettings -AllowDraft:($env:WYATT_SETUP -eq '1')
$settings = $found.Settings
$settingsPath = "wyatt.settings.json on $($found.Source)"

$codexCommand = $settings.builder.codex_command
if (-not $codexCommand) { $codexCommand = 'codex' }
$codexCommand = [Environment]::ExpandEnvironmentVariables($codexCommand)

if ($codexCommand -ne 'codex' -and -not (Test-Path $codexCommand)) {
    throw "Codex command line tool not found at: $codexCommand (builder.codex_command in $settingsPath)"
}

$shellDir = $settings.builder.sandbox_shell_dir
if ($shellDir) {
    $shellDir = [Environment]::ExpandEnvironmentVariables($shellDir)
    if (-not (Test-Path (Join-Path $shellDir 'pwsh.exe'))) {
        throw "No pwsh.exe in builder.sandbox_shell_dir: $shellDir"
    }
}

$windowsSandbox = $settings.builder.windows_sandbox
$sandboxArgs = @()
if ($IsWindows) {
    if (-not $windowsSandbox) {
        throw "builder.windows_sandbox is not set in $settingsPath. On Windows set it to `"elevated`" or `"unelevated`": the same value as the [windows] sandbox line in your own Codex config.toml, which Wyatt runs do not read."
    }
    if ($windowsSandbox -notin @('elevated', 'unelevated')) {
        throw "builder.windows_sandbox must be `"elevated`" or `"unelevated`", not `"$windowsSandbox`" ($settingsPath)"
    }
    $sandboxArgs = @('-c', "windows.sandbox=`"$windowsSandbox`"")
}

$originalPath = $env:PATH
$exitCode = 1
try {
    if ($shellDir) { $env:PATH = "$shellDir;$originalPath" }
    & $codexCommand @sandboxArgs @CodexArgs
    $exitCode = $LASTEXITCODE
}
catch {
    Write-Error $_
    $exitCode = 1
}
finally {
    $env:PATH = $originalPath
}

exit $exitCode
