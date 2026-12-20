# Shared helper for the Wyatt PowerShell scripts: read wyatt.settings.json from a place the
# builder cannot change. Dot-source it:  . (Join-Path $PSScriptRoot 'lib/settings.ps1')
#
# Why: a builder worktree holds its own copy of wyatt.settings.json. Reading that copy let an
# unreviewed branch choose the executable, sandbox and models for the next run. The settings
# now come from the committed file at the commit refs/remotes/<remote>/<main> points to, found
# through the main checkout. The full ref name matters: a bare "origin/main" can resolve to a
# local branch or tag of that name first.
#
# A draft (the main checkout's uncommitted file) is used only with -AllowDraft, only when no
# settings are committed on main yet, and only from the main checkout. That is setup, nothing
# else: cleanup, dispatch and review never pass -AllowDraft. Mirrors scripts/lib/settings.mjs.

function Get-WyattSettings {
    param([switch]$AllowDraft)

    $sep = [IO.Path]::DirectorySeparatorChar
    $commonDir = (git rev-parse --path-format=absolute --git-common-dir 2>$null)
    if ($LASTEXITCODE -ne 0 -or -not $commonDir) {
        throw 'Not inside a git repository. Run this from the project or one of its worktrees.'
    }
    $mainRoot = Split-Path ($commonDir -replace '/', $sep) -Parent
    $workingCopy = Join-Path $mainRoot 'wyatt.settings.json'

    # The remote and main branch names come from the main checkout's file when it reads,
    # and are checked against the committed settings below.
    $remote = 'origin'; $mainBranch = 'main'; $draft = $null
    if (Test-Path -LiteralPath $workingCopy) {
        try {
            $draft = Get-Content -Raw -LiteralPath $workingCopy | ConvertFrom-Json
            if ($draft.project.remote) { $remote = $draft.project.remote }
            if ($draft.project.main_branch) { $mainBranch = $draft.project.main_branch }
        }
        catch { $draft = $null }
    }

    $ref = "refs/remotes/$remote/$mainBranch"
    $commit = (git -C $mainRoot rev-parse --verify --quiet "$ref^{commit}" 2>$null)
    if ($LASTEXITCODE -eq 0 -and $commit) {
        $committed = (git -C $mainRoot show "${commit}:wyatt.settings.json" 2>$null)
        if ($LASTEXITCODE -eq 0 -and $committed) {
            try { $settings = ($committed -join "`n") | ConvertFrom-Json }
            catch { throw "wyatt.settings.json on $remote/$mainBranch is not valid JSON: $($_.Exception.Message)" }
            $committedRemote = if ($settings.project.remote) { $settings.project.remote } else { 'origin' }
            $committedMain = if ($settings.project.main_branch) { $settings.project.main_branch } else { 'main' }
            if ($committedRemote -ne $remote -or $committedMain -ne $mainBranch) {
                throw "The main checkout names $remote/$mainBranch but the settings committed there name $committedRemote/$committedMain. Fix the main checkout's wyatt.settings.json."
            }
            return [pscustomobject]@{ Settings = $settings; MainRoot = $mainRoot; Source = "$remote/$mainBranch"; Commit = $commit }
        }
    }

    if (-not $AllowDraft) {
        throw "No wyatt.settings.json committed on $remote/$mainBranch. Merge the setup first (fetch if it is merged)."
    }
    if (-not $draft) { throw "No readable wyatt.settings.json in the main checkout at $mainRoot. Run Wyatt setup first." }
    $top = (git rev-parse --show-toplevel 2>$null) -replace '/', $sep
    if (-not $top -or ($top.TrimEnd('\', '/') -ine $mainRoot.TrimEnd('\', '/'))) {
        throw 'Draft settings are for setup only, from the main checkout. A worktree never uses a draft.'
    }
    Write-Warning "wyatt.settings.json is not on $remote/$mainBranch yet. Using the main checkout's draft; this is for setup only."
    return [pscustomobject]@{ Settings = $draft; MainRoot = $mainRoot; Source = 'draft'; Commit = $null }
}
