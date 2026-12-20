<#
.SYNOPSIS
    Remove Wyatt builder worktrees and branches whose work is already on main.

.DESCRIPTION
    Dry run by default: it prints exactly what it would remove. The only thing a dry
    run changes is the remote-tracking refs, which it fetches. Pass -Execute to
    actually delete; it checks every item again just before acting on it.

    It reads wyatt.settings.json for the worktrees folder, the branch prefix, the
    remote and the main branch. It only ever touches worktrees inside the worktrees
    folder and branches that start with the branch prefix.

    Safety rules, each of which exists because of something that happened:

    - A worktree is removed only when all three hold: its HEAD is an ancestor of
      main on the remote, that HEAD is not simply one of main's own commits, and it
      has no uncommitted changes. Anything else is listed and left, with the reason.

      Three tests have each looked sufficient and each would have deleted live work.
      "Its branch is missing from the remote": a running builder has not pushed, so
      it always looks that way. "Its branch is merged": a run that has created its
      branch but not committed sits exactly at main's tip, which is merged by
      definition. And "its HEAD is an ancestor of main": same commit, same problem,
      and a run that has not written a file yet is clean too.
    - A worktree locked with `git worktree lock` belongs to a run and is never
      removed; git itself also refuses to remove it. The lead locks it right after
      creating it and unlocks it when the work has merged or been abandoned.
      Why: a run resuming work on an already-merged branch sits on a merged commit
      and is clean until it writes, so it looked removable.
    - A worktree whose branch does not start with the branch prefix is left alone.
    - Just before each removal the script reads the worktree's state again. If
      anything changed since the plan (branch, HEAD, changes, a lock), it skips
      that worktree. Why: a builder can write between the plan and the removal.
    - Removal is `git worktree remove` without --force, so git itself refuses a
      worktree with changes or untracked files. Untracked files are always counted,
      whatever the owner's status.showUntrackedFiles setting. There is no fallback
      that deletes the folder anyway. Files git ignores, such as installed
      dependencies, go with the worktree. Work kept in an ignored file is lost:
      never keep work in ignored files.
    - It never runs `git worktree prune`, which would also touch worktrees outside
      Wyatt's folder.
    - Main is pinned to one commit, read through its full ref name
      (refs/remotes/<remote>/<main>), so a local branch or tag named like it cannot
      stand in for it.
    - Folders under the worktrees folder that git does not know about are listed
      for the owner and never deleted. Why: their contents are unknown.
    - A remote branch is deleted only if its tip is still the commit the plan
      checked against main (--force-with-lease). Why: someone may push to it during
      cleanup. A branch that became checked out since the plan is skipped.
    - If any git command that inspects state fails, the script stops. If anything
      it tried to remove or delete failed, it says so and exits with 1.
    - Worktrees merged by fast-forward or squash are kept: their tips do not prove
      the work came in from the side. Wyatt merges with a merge commit.
    - main is never touched.
    - No process is ever killed. A blanket "stop every node process" once nearly
      killed sixteen running builder sessions.

      When a file is locked, two separate lists are printed, because they answer two
      different questions. "Runs from inside the repository" answers what is SAFE TO
      STOP. "Names the stuck path on its command line" answers what is HOLDING THE
      FILE: the real holders once ran from the system Node install, outside the
      repository, so the first list said none while four processes held the folder.
      The second list is evidence, not permission: a builder can appear in it, so read
      the command lines before stopping anything.

    Tested on Windows with PowerShell 7.

.EXAMPLE
    pwsh -File cleanup-worktrees.ps1
    Show what would be removed.

.EXAMPLE
    pwsh -File cleanup-worktrees.ps1 -Execute
    Remove it.
#>
[CmdletBinding()]
param(
    [switch]$Execute
)

$ErrorActionPreference = 'Stop'

# Settings come from main, through the main checkout, even when this runs from a worktree.
# Read them, fetch, then read them again, so the policy is the one on main now.
. (Join-Path $PSScriptRoot 'lib/settings.ps1')
$found = Get-WyattSettings
# Windows paths use backslashes; elsewhere this is a no-op.
$sep = [IO.Path]::DirectorySeparatorChar
$repo = $found.MainRoot -replace '/', $sep
Set-Location -LiteralPath $repo

# Run git and stop on failure, so a broken inspection never reads as "safe to remove".
function Invoke-Git {
    $output = & git @args 2>$null
    if ($LASTEXITCODE -ne 0) { throw "git $($args -join ' ') failed (exit $LASTEXITCODE). Stopped here." }
    return $output
}

$firstRemote = if ($found.Settings.project.remote) { $found.Settings.project.remote } else { 'origin' }
Invoke-Git fetch --prune $firstRemote | Out-Null
$found = Get-WyattSettings
$settings = $found.Settings
$remote = if ($settings.project.remote) { $settings.project.remote } else { 'origin' }
$main = if ($settings.project.main_branch) { $settings.project.main_branch } else { 'main' }
$treesFolder = if ($settings.paths.worktrees) { $settings.paths.worktrees } else { '.wyatt-worktrees' }
$prefix = if ($settings.paths.branch_prefix) { $settings.paths.branch_prefix } else { 'wyatt/' }
$treesRoot = (Join-Path $repo ($treesFolder -replace '/', $sep)).TrimEnd($sep)
$remoteMain = "$remote/$main"
# One pinned commit for every check below.
$mainCommit = (Invoke-Git rev-parse --verify "refs/remotes/$remote/$main^{commit}")
$problems = 0

function Write-Section($text) { Write-Host "`n$text" -ForegroundColor Cyan }
function Write-Plan($verb, $item) {
    $tag = if ($Execute) { $verb } else { "would $verb" }
    Write-Host ("  {0,-14} {1}" -f $tag, $item)
}

Write-Section "Main is $remoteMain at $($mainCommit.Substring(0, 12))"

# --- what is already on main -------------------------------------------------

# Read the full refname, not the short one. `refs/remotes/origin/HEAD` -- the symbolic ref that
# records the remote's default branch -- shortens to `origin`, not to `HEAD`, so a guard written
# against 'HEAD' never fired and the script offered to `git push origin --delete origin`. The full
# name is unambiguous.
# The tip is read in the same call that decides the branch is merged, so the lease below
# protects exactly the commit that was checked against main.
$mergedRemote = @(
    Invoke-Git for-each-ref --merged $mainCommit --format='%(refname) %(objectname)' "refs/remotes/$remote/" |
        ForEach-Object {
            $ref, $tip = $_ -split ' ', 2
            [pscustomobject]@{ Name = ($ref -replace "^refs/remotes/$([regex]::Escape($remote))/", ''); Tip = $tip }
        } |
        Where-Object { $_.Name -and $_.Name -ne 'HEAD' -and $_.Name -ne $main -and $_.Name -notmatch '^refs/' -and $_.Name.StartsWith($prefix) }
)

# --- worktrees ---------------------------------------------------------------

function Get-Worktrees {
    $list = @()
    $current = $null
    foreach ($line in (Invoke-Git worktree list --porcelain)) {
        if ($line -like 'worktree *') {
            if ($current) { $list += $current }
            $current = [pscustomobject]@{ Path = ($line.Substring(9) -replace '/', $sep); Branch = $null; Locked = $false }
        }
        elseif ($line -like 'branch *') {
            $current.Branch = $line.Substring(7) -replace '^refs/heads/', ''
        }
        elseif ($line -eq 'locked' -or $line -like 'locked *') {
            $current.Locked = $true
        }
    }
    if ($current) { $list += $current }
    return $list
}
$worktrees = @(Get-Worktrees)

$builderTrees = @($worktrees | Where-Object { $_.Path.StartsWith($treesRoot + $sep, [StringComparison]::OrdinalIgnoreCase) })

$mainLine = @(Invoke-Git rev-list --first-parent $mainCommit)

# Read one worktree's state. Every git call must succeed; a failure stops the script.
function Get-TreeState($tree) {
    # Read the registration fresh: branch and lock can change between plan and removal.
    $now = @(Get-Worktrees | Where-Object { $_.Path -eq $tree.Path })
    if ($now.Count -ne 1) { return [pscustomobject]@{ Removable = $false; Head = $null; Branch = $null; Gone = $true } }
    $branch = $now[0].Branch
    $head = (Invoke-Git -C $tree.Path rev-parse HEAD)
    # -uall and the -c setting count every untracked file, whatever the owner's git config says.
    $dirty = @(Invoke-Git -C $tree.Path -c status.showUntrackedFiles=all status --porcelain -uall --ignore-submodules=none)

    # The only safe test is whether this worktree's own commits are already on main.
    #
    # An earlier version also treated "branch absent from the remote" as safe, to catch
    # branches GitHub auto-deleted after merge. That is WRONG and would have destroyed
    # live work: a builder run creates its branch locally and does not push until it
    # finishes, so an in-flight worktree is always absent from the remote. Uncommitted
    # work in a worktree exists nowhere else.
    #
    # Asking git whether HEAD is an ancestor of the pinned main commit answers the real question and
    # covers the auto-deleted case too, since a merged branch's commits are on main
    # whatever happened to its name.
    & git merge-base --is-ancestor $head $mainCommit 2>$null
    if ($LASTEXITCODE -gt 1) { throw "git merge-base failed for $($tree.Path). Nothing was changed." }
    $onMain = ($LASTEXITCODE -eq 0)

    # "Ancestor of main" is necessary but NOT sufficient, and this is the third time that
    # distinction has nearly destroyed live work. A builder run that has created its branch but
    # not yet committed sits on a commit that IS main -- so it is an ancestor of main, and a
    # run that has not written a file yet is also clean. Both guards pass and the worktree
    # looks disposable while somebody is working in it.
    #
    # The discriminator: a branch whose work was merged sits on a commit that came in from the
    # side and is NOT on main's own first-parent line. A branch that never did work sits on a
    # commit that IS one of main's own. So require both -- the tip is on main, and the tip is
    # not simply a commit of main itself.
    $didOwnWork = $onMain -and ($mainLine -notcontains $head)
    $locked = $now[0].Locked
    $prefixed = [bool]($branch -and $branch.StartsWith($prefix))

    [pscustomobject]@{
        Head = $head; Branch = $branch; Dirty = $dirty.Count; OnMain = $onMain; DidOwnWork = $didOwnWork
        Locked = $locked; Prefixed = $prefixed; Gone = $false
        Removable = ($prefixed -and -not $locked -and $onMain -and $didOwnWork -and $dirty.Count -eq 0)
    }
}

$removable = @()
$keptTrees = @()
foreach ($tree in $builderTrees) {
    $state = Get-TreeState $tree
    if ($state.Removable) {
        $removable += [pscustomobject]@{ Path = $tree.Path; Branch = $tree.Branch; Head = $state.Head }
    }
    else {
        $reason = if (-not $state.Prefixed) { "branch does not start with $prefix" }
        elseif ($state.Locked) { 'locked by a run (git worktree lock)' }
        elseif (-not $state.OnMain) { 'has commits not on main' }
        elseif (-not $state.DidOwnWork) { 'sits on a main commit - in flight, nothing merged from it' }
        else { "has $($state.Dirty) uncommitted change(s)" }
        $keptTrees += [pscustomobject]@{ Path = $tree.Path; Branch = $tree.Branch; Reason = $reason }
    }
}

# Folders git does not know about. Listed, never deleted: nobody knows what is in them.
$registeredPaths = @($worktrees | ForEach-Object { $_.Path })
$unregistered = @()
if (Test-Path $treesRoot) {
    $unregistered = @(Get-ChildItem $treesRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { $registeredPaths -notcontains $_.FullName } | ForEach-Object { $_.FullName })
}

Write-Section "Worktrees under $treesFolder ($($builderTrees.Count) registered)"
if ($removable.Count -eq 0) { Write-Host '  nothing to remove' }
foreach ($tree in $removable) {
    $label = if ($tree.Branch) { $tree.Branch } else { 'detached' }
    Write-Plan 'remove' ("{0}  [{1}]" -f (Split-Path $tree.Path -Leaf), $label)
}
foreach ($tree in $keptTrees) {
    $label = if ($tree.Branch) { $tree.Branch } else { 'detached' }
    Write-Host ("  KEEP           {0}  [{1}] - {2}" -f (Split-Path $tree.Path -Leaf), $label, $tree.Reason) -ForegroundColor Yellow
}
foreach ($dir in $unregistered) {
    Write-Host ("  NOT REGISTERED {0} - git does not know this folder. Left alone; check it by hand." -f (Split-Path $dir -Leaf)) -ForegroundColor Yellow
}

# --- branches ----------------------------------------------------------------

# A branch checked out in any worktree is off limits, whatever its merge state. A Codex
# run that has created its branch but not yet committed sits exactly at main's tip, which
# makes it "merged" by definition and put it on this list. git branch -d would refuse,
# but a plan that proposes deleting live work is a plan nobody can skim safely.
#
# A worktree this run removes frees its branch, so that branch is planned for deletion in
# the same pass. Its commits are on main, which is why the worktree is removable at all. If
# the removal fails, `git branch -d` still refuses a branch that is checked out.
$removablePaths = @($removable | ForEach-Object { $_.Path })
$checkedOut = @($worktrees | Where-Object { $removablePaths -notcontains $_.Path } | ForEach-Object { $_.Branch } | Where-Object { $_ })

$localMerged = @(
    Invoke-Git branch --merged $mainCommit --format='%(refname:short)' |
        Where-Object { $_ -and $_ -ne $main -and $_.StartsWith($prefix) -and $checkedOut -notcontains $_ }
)
$localUnmerged = @(
    Invoke-Git branch --no-merged $mainCommit --format='%(refname:short)' |
        Where-Object { $_ -and $_ -ne $main -and $_.StartsWith($prefix) -and $checkedOut -notcontains $_ }
)
$mergedRemote = @($mergedRemote | Where-Object { $checkedOut -notcontains $_.Name })

if ($checkedOut.Count) {
    Write-Section 'In use by a worktree - excluded from everything below'
    $checkedOut | ForEach-Object { Write-Host "  $_" -ForegroundColor Yellow }
}

Write-Section "Local branches merged into $remoteMain ($($localMerged.Count))"
if ($localMerged.Count -eq 0) { Write-Host '  none' }
$localMerged | ForEach-Object { Write-Plan 'delete' $_ }
if ($localUnmerged.Count) {
    Write-Host "`n  Not merged - left alone, review these yourself:" -ForegroundColor Yellow
    $localUnmerged | ForEach-Object { Write-Host "    $_" -ForegroundColor Yellow }
}

Write-Section "Remote branches merged into $remoteMain ($($mergedRemote.Count))"
if ($mergedRemote.Count -eq 0) { Write-Host '  none' }
$mergedRemote | ForEach-Object { Write-Plan 'delete' ("{0}/{1}  at {2}" -f $remote, $_.Name, $_.Tip.Substring(0, 12)) }

# --- act ---------------------------------------------------------------------

if (-not $Execute) {
    Write-Host "`nDry run. Re-run with -Execute to apply." -ForegroundColor Green
    return
}

Write-Section 'Removing worktrees'
$failed = @()
$skipped = @()
foreach ($tree in $removable) {
    # Read the state again right before removing. Anything new since the plan wins.
    $now = Get-TreeState $tree
    if (-not $now.Removable -or $now.Head -ne $tree.Head -or $now.Branch -ne $tree.Branch) {
        $skipped += $tree.Path
        Write-Host "  skipped $(Split-Path $tree.Path -Leaf) - it changed since the plan" -ForegroundColor Yellow
        continue
    }
    # No --force: git refuses a worktree with changes or untracked files. No fallback.
    & git -c status.showUntrackedFiles=all worktree remove $tree.Path 2>$null
    if ($LASTEXITCODE -ne 0 -or (Test-Path -LiteralPath $tree.Path)) { $failed += $tree.Path }
    else { Write-Host "  removed $(Split-Path $tree.Path -Leaf)" }
}
$skippedBranches = @($removable | Where-Object { $skipped -contains $_.Path -or $failed -contains $_.Path } | ForEach-Object { $_.Branch })

$failed = @($failed | Select-Object -Unique)
$problems += $failed.Count
if ($failed.Count) {
    Write-Host "`nCould not remove these - git refused (changes or untracked files), or a process is holding a file open:" -ForegroundColor Red
    $failed | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }

    # Two different questions, deliberately kept apart.
    #
    # "Runs from inside the repo" answers WHAT IS SAFE TO STOP. It is the rule that stopped a
    # blanket `Get-Process node | Stop-Process` killing sixteen builder sessions.
    #
    # It is useless for answering WHAT IS HOLDING THE FILE. On the same day, the actual holders
    # were four node.exe processes running the web suite from the system Node install -- outside
    # the repo, so invisible here, and this reported "none found" while four processes plainly
    # held the directory. Matching the command line found them instantly.
    #
    # So report both, and never conflate them: the second list is evidence, not permission.
    Write-Host "`nRunning from inside this repository - safe to stop:" -ForegroundColor Yellow
    $inside = @(Get-Process -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -and $_.Path.StartsWith($repo, [StringComparison]::OrdinalIgnoreCase) })
    if ($inside) { $inside | Select-Object Id, ProcessName, Path | Format-Table -AutoSize }
    else { Write-Host '  none' }

    Write-Host "Naming one of these paths on their command line - READ BEFORE STOPPING:" -ForegroundColor Yellow
    $referencing = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $cl = $_.CommandLine; $cl -and ($failed | Where-Object { $cl -like "*$(Split-Path $_ -Leaf)*" }) } |
        Where-Object { $inside.Id -notcontains $_.ProcessId })
    if ($referencing) {
        $referencing | Select-Object ProcessId, Name, CommandLine | Format-List
        Write-Host 'A Codex runtime can appear here. Check each command line before stopping anything.' -ForegroundColor Yellow
        Write-Host 'Stop one with:  Stop-Process -Id <id> -Force    then re-run this script.' -ForegroundColor Yellow
    }
    else {
        Write-Host '  none - a handle on the directory itself (a shell or Explorer sitting in it)' -ForegroundColor Yellow
        Write-Host '  leaves empty folders nothing references. Harmless, gitignored, gone on reboot.' -ForegroundColor Yellow
    }
}

Write-Section 'Deleting branches'
# Branches checked out right now, read again: a run may have started since the plan.
$inUseNow = @(Get-Worktrees | ForEach-Object { $_.Branch } | Where-Object { $_ })
$localRefused = @()
foreach ($branch in $localMerged) {
    if ($skippedBranches -contains $branch -or $inUseNow -contains $branch) {
        Write-Host "  kept local $branch - in use or its worktree was kept" -ForegroundColor Yellow
        $localRefused += $branch
        continue
    }
    & git merge-base --is-ancestor "refs/heads/$branch" $mainCommit 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  kept local $branch - it moved past main since the plan" -ForegroundColor Yellow
        $localRefused += $branch
        continue
    }
    & git branch -d $branch
    if ($LASTEXITCODE -ne 0) { $problems++; $localRefused += $branch }
}
foreach ($entry in $mergedRemote) {
    $branch = $entry.Name
    # Nothing reaches a remote delete without a name of its own. This is the one irreversible thing
    # the script does, and it once produced a branch name out of a pointer.
    if (-not $branch -or $branch -eq $main -or $branch -eq 'HEAD' -or $skippedBranches -contains $branch -or
        $inUseNow -contains $branch -or $localRefused -contains $branch) {
        Write-Host "  kept $remote/$branch on the remote"
        continue
    }
    # Delete only if the remote tip is still the commit the plan checked against main.
    & git push $remote "--force-with-lease=refs/heads/${branch}:$($entry.Tip)" ":refs/heads/$branch"
    if ($LASTEXITCODE -ne 0) { $problems++ }
}
& git fetch --prune $remote | Out-Null

Write-Section 'Left standing'
git branch -a
git worktree list

if ($problems) {
    Write-Host "`n$problems removal(s) or deletion(s) failed. See above." -ForegroundColor Red
    exit 1
}
