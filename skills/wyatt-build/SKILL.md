---
name: wyatt-build
description: The Wyatt build loop. Use whenever the owner asks to write, send or run a brief, when the builder reports back, when asked to review, correct, open, check or merge a pull request, and before any big proposal is acted on.
---

# Wyatt: the build loop

This skill is the order of work. The rules and their reasons are in
`${CLAUDE_PLUGIN_ROOT}/rulebook/RULEBOOK.md`; read it first in each session. The
text sent to the builder is in `${CLAUDE_PLUGIN_ROOT}/templates/dispatch.md`, and
only there: copy each block from that file every time, filling the `{placeholders}`
from the brief and `wyatt.settings.json`.

Scripts, run on the builder's machine. The launcher and checks need Node; the
cleanup script needs PowerShell 7:

- Brief checker: `node ${CLAUDE_PLUGIN_ROOT}/scripts/check-brief.mjs <brief>`
- Launcher: `node ${CLAUDE_PLUGIN_ROOT}/scripts/invoke-agent.mjs`. Every agent goes
  through it; never start an agent directly.
- Direct-to-main check: `node ${CLAUDE_PLUGIN_ROOT}/scripts/check-direct-to-main.mjs`
- Builder diff check: `node ${CLAUDE_PLUGIN_ROOT}/scripts/check-builder-diff.mjs --worktree <worktree> --branch <branch> --start <start commit>`
- Cleanup: `pwsh -NoProfile -File ${CLAUDE_PLUGIN_ROOT}/scripts/cleanup-worktrees.ps1`

If this session has no shell on the builder's machine, say so in the first line
and stop. Do not hand the owner commands to carry.

## 0. Before the run

1. Read `wyatt.settings.json`. If `wyatt` is `"1"`, the project must migrate to
   version 2 before its next dispatch: run the Wyatt start skill's migration step,
   which is a setup pull request the owner merges. Until then, stop. A run already
   started with the version 1 launcher may be finished with it (correction,
   question) and landed; nothing new is dispatched.
2. **Sensitive areas.** List the files the run will touch. If any match a
   `sensitive_areas` entry and the run is a single brief, do not ask now: the one
   question comes at the merge (section 6). For a longer run, ask that entry's
   `question`, word for word, once, with the pop-up question tool if you have it. Record the answer and the date for this
   run. A yes covers this run and its chain of briefs only. If sensitive work shows
   up later in the run, or the work becomes riskier than what was agreed, ask again.
3. **Big proposal?** A plan for a new project or version, a data model or
   architecture change, work that will become three or more briefs, or anything you
   judge complex enough to need more thought. Check again partway through: it is
   big once separate briefs add up to three.

   **First, check for the light path.** If this is a small first version by every line
   of the list in rulebook section 4, tell the owner in one sentence, for example "This
   is small, so I'll skip the plan reviews and have the finished code checked once."
   Skip the steps below. The independent review in section 5 still happens.

   Otherwise, if it is big:
   1. Flag it to the owner first, in two or three sentences: that it is big and why.
   2. Write the proposal to a file outside the repository.
   3. Send it with the `second-opinion-command` block twice, each a fresh session:
      once as `--role second-opinion` with `second-opinion-prompt`, once as
      `--role red-team` with `red-team-prompt`.
   4. If the settings name `review.third_opinion`, send it a third time as
      `--role third-opinion` with `third-opinion-prompt`, passing the proposal and
      any file it depends on with `--input` (that reviewer has no tools and reads
      only what it is given). If it ends `outcome: quota-exhausted`, do not go on
      quietly: ask the owner one question with three answers, wait until the quota
      resets (the launcher prints `quota_resets_at` when agy names it), upgrade
      their plan for higher limits, or go ahead without it this once. Record the
      answer in the decision record. Any other failure of it is reported to the
      owner like a failed review.
   5. Show the owner the proposal and every answer side by side, with what you
      changed and what you disagree with.
   6. Record the outcome in the decision record. This step cannot be skipped. If the
      second opinion or the red team cannot be reached, wait, or log the owner's explicit decision to go
      ahead without it.

## 1. Write the brief

1. `git fetch` and note main's commit.
2. Copy `${CLAUDE_PLUGIN_ROOT}/templates/brief.md` to the briefs folder as the next
   unused number. List the folder and open pull requests first; treat untracked
   brief files as taken.
3. Fill every section. Tier and effort each get their own field. Every fact about
   the code gets `file:line`, read today. In a sensitive area, say which files a reviewer
   can't read as text. If there are any, tell the owner now that the review will need
   their yes to leave those out, and that merging it will need another.
4. Go through the nine checks in rulebook section 5.
5. Run the brief checker. Fix every FAIL. Read every warning.
6. Get the brief onto main: run the direct-to-main check, then commit and push it
   straight to main if it passes; otherwise open a pull request. If main is
   protected and refuses the push, open a pull request for the brief and merge it
   through the gate in section 6. Do not ask for the protection to be lifted.

## 2. Dispatch

1. Confirm the brief is on main after a fetch.
2. Run `git status` in the main checkout. Sort out anything unresolved first.
3. Prepare the worktree, from PowerShell, with values from the settings.
   `<repo_root>` is the main checkout's full path: the folder above
   `git rev-parse --path-format=absolute --git-common-dir`.
   ```powershell
   $ErrorActionPreference = 'Stop'
   git -C '<repo_root>' fetch <remote>
   if ($LASTEXITCODE) { throw 'fetch failed' }
   git -C '<repo_root>' worktree add --lock --reason "wyatt run" --no-track '<repo_root>\<worktrees>\<name>' -b <branch_prefix><name> refs/remotes/<remote>/<main_branch>
   if ($LASTEXITCODE) { throw 'worktree add failed' }
   Push-Location -LiteralPath '<repo_root>\<worktrees>\<name>'
   <install command>
   if ($LASTEXITCODE) { throw 'install failed' }
   git status --short -uall
   git rev-parse HEAD
   Pop-Location
   ```
   Stop at the first failure and tell the owner; do not dispatch into a half-made
   worktree. Write down the branch name and the full commit `git rev-parse HEAD`
   prints: that is the run's **start commit**, and review compares against both.
   `--lock` marks the worktree as owned by a run, so the cleanup script and git
   itself refuse to remove it. Unlock it only after the work has merged or the run
   is abandoned.
   `--no-track` keeps the new branch from tracking main, so a bare `git push`
   from it can never land on main. `git status --short` must print nothing after
   the install. If it shows a file, such as a lockfile the install wrote, fix the
   setup on main first; do not hand the builder a worktree that already has
   changes.
4. Write the `dispatch-prompt` block, filled in, to a prompt file outside the
   worktree.
5. Run the `dispatch-command` block with the brief's tier and effort, and the start
   commit you wrote down. The launcher picks the model from `builder.models`. Run it
   in the background if your tool allows, and leave the worktree alone until it
   returns.
6. Keep the run id from the `wyatt-run:` line. Read the `outcome:` line and the
   report at the `result:` path. If the launcher refuses, it says why in one line:
   usually an agent that has not proved its sandbox on this machine (run the check
   it names) or a worktree that is not locked or not clean. Never work around a
   refusal.
7. A `review-size:`, `review-cannot-show:` or `needs-two-reviews:` line matters when the
   work needs the independent review in section 5. Then tell the owner now, and split the
   work, settle the file or undo the commit before going on.

## 3. Review

In this order, against the brief:

1. The brief again.
2. The report against the worktree: run the builder diff check with the branch
   and the full start commit you wrote down. Anything it marks blocking (a builder commit, anything staged, a change
   to a read-only or forbidden path or to the files that steer agents) stops the
   review: report it to the owner. Compare its file list with the headings the
   builder claims, and read every new file in full. Check that each new or changed text file ends with a
   newline and has no byte order mark; builders often miss both.
3. The whole diff.
4. The tests, on their own. For each: what change would make it fail? Prove the
   important ones by breaking the code, watching the test fail, and restoring it.
5. The report itself. No single final verdict line (outcome `no-verdict`) means
   ask, with the `question-command` and `question-prompt` blocks; do not re-run.
6. Run the checks yourself with the `verify-command` block, every time. It runs the
   verify command inside the builder's sandbox, never with your own rights. Only
   outcome `completed` counts. Its `content:` id must equal the last build's or
   correction's, unless you made your own fixes since (list them for the write-up).
   If it does not, or the outcome is `changed-files`, stop and look.

If the change produces something a person sees, look at it. List what no test
covers for the owner.

Mark each finding **blocking** or **note**.

## 4. Correct

- Wording only, in a file under `lead_copy_paths`: edit it yourself in any work, when
  rulebook section 8 allows it. Show the owner the old and new words side by side and get
  their yes to exactly those, commit the edit on its own after the builder's work is
  committed, with a line `Owner-approved-wording: <date of the yes>` in its message, and run
  verify. It must print `wording-only:` for that commit, and the lines under it must be the
  words the owner saw. If it does not, undo the commit and
  send the change to the builder. Never add that line without the yes.
  Make these edits last. If the builder has to correct something afterwards, take the
  wording commit off first, note its id, let the builder correct its own work and commit
  that, then put the wording back with `git cherry-pick <id>` and verify again.
  Otherwise the correction starts on your words, and nobody can say who wrote the result.
- Small, exact, in scope: ask the owner first, with the exact change and what could go wrong
  in one short question. On a yes, fix it yourself after the builder's turn has ended, and
  record it for the write-up. If the owner is not there, send it to the builder.
  Never in work that gets an independent review (section 5,
  step 3), before that review or after it: send even a one-line fix to the builder. If the
  owner waived that review for this diff, it is work without one. The
  launcher refuses to review a branch that holds your own edits, apart from plain `.md`
  notes under `direct_to_main_paths`. A script, a link or an agent's instructions kept
  there count as your edits.
- Needs implementation or judgement: send it back to the same session with the
  `correction-command` and `correction-prompt` blocks, if rulebook section 8 allows a
  correction here. If it does not: a new brief.
- Then review again from step 3, including a new verify run: your own fixes change
  the content id too.

## 5. Land

1. Stage files by name, only what was reviewed. Never `git add -A`. Then run
   `git write-tree` in the worktree: it must print the verify run's `content:` id.
   If it does not, something unreviewed is in the worktree or something reviewed
   is left out. A file that should not land is deleted from the worktree, and the
   verify runs again.
2. Commit in the worktree. Do not push yet if the work needs the review in step 3.
3. **Independent review of the finished work,** when it touches a sensitive area or took
   the light path. Follow "Good enough, stop" in rulebook section 4:
   1. Run the `sensitive-red-team-command` and `sensitive-red-team-prompt` blocks, as
      section 4 of `templates/dispatch.md` describes. The launcher refuses unless the
      newest verify run passed on exactly the committed content. It picks a reviewer from
      outside every author's company, or two from two companies when there is none. Run it
      with `--dry-run` first: that lists everything in the way at once, so the owner gets
      one question, not one after each refusal.
      If it refuses because it cannot show a file or account for a commit, or ends
      `partial`, `one-of-two` or `incomplete-read`, do what that section says. Never leave a
      file out, or accept a commit, without the owner's yes.
   2. Sort every finding into blocking or note, by the rulebook's list and not by the
      reviewer's label. Put the notes in one issue. Do not fix them. On a branch that got
      two reviews, the owner decides about a blocking finding in work that is not only the
      builder's.
   3. Nothing blocking: the review is done. Go to step 4.
   4. Something blocking, on a branch with commits the owner accepted after the builder's
      last run: undo nothing, and do what section 4 of `templates/dispatch.md` says under
      "Two reviews". Otherwise, something blocking: undo the local commit but keep the files, with
      `git -C <worktree> reset <start commit>`. This is safe only because the branch
      has not been pushed or updated from main. A wording commit of yours on top is taken
      off first and put back after, as section 4 says. Send only the blocking findings to the
      builder with the `correction-command` and `correction-prompt` blocks. Then go
      through section 3 and steps 1 and 2 again.
   5. Run one second round, with the `follow-up-review-command` and
      `follow-up-review-prompt` blocks and the first round's run id.
   6. Still blocking: stop and ask the owner the question in rulebook section 4. Never
      start a third round without their yes.

   If no reviewer may do it, work in a sensitive area waits, or the owner waives the
   review for this one diff and the write-up says so. On the light path, carry on and
   say in the write-up that no independent reviewer read the work.
4. Push the branch by name: `git push -u <remote> <branch>`.
5. Open the pull request with `${CLAUDE_PLUGIN_ROOT}/templates/pr-writeup.md`. The
   write-up is the whole review. Include the `merge_deploys` sentence and the
   sensitive-area status. No closing keywords.

## 6. Merge gate

Read the actual check results; never infer them:

```
gh pr checks <number> --json name,bucket
```

Every name in `checks.expected` must appear with bucket `pass`. A name that is
missing, pending or skipped is a stop, the same as a failure.

Right after a pull request opens, `gh` can print "no checks reported" because the
checks have not started yet. Wait a minute and read again. A check still missing
after ten minutes is a stop. If main has moved,
update the branch, push, and wait for the checks again.

Put the independent review from section 5 in the write-up: its run id, the commit it
covers, what was blocking and what became an issue. An update from main that merged
without a conflict and changed none of this change's files needs a new verify run and
the checks, not a new review. Neither does a commit that verify prints as `wording-only:`,
and the owner's yes to those exact words is their sign-off for it. After any other change to the branch, verify it and run a
review round again, within the two-round limit. If the update conflicts, do not settle it
yourself in work that needs an independent review, because the launcher will not review your
edits: undo it with `git merge --abort`, and have the builder carry the work over in a fresh
build on main. Dispatch that with `carry-over-dispatch-command`, so the work's authors stay
its authors.

**A review that ended `partial`.** Ask the owner before merging, every time, even when they
said yes for the whole run: name each file the reviewer did not see, and say what it is.
In a sensitive area with a single brief, put this in the one question below.

**A branch that got two reviews.** The same: ask the owner before merging, every time. Name
the commits that were not only the builder's, and any blocking finding they have to decide.

**Sensitive area, single brief.** Ask one question now, in place of the start-of-run
question and the sign-off below: show the result, name the area and what could go wrong
there, and ask whether to merge. Record the answer for both.

**Owner sign-off.** If the change alters anything people see or use (a screen,
wording, an email, a flow, a default, behaviour another system relies on), show the
owner the real thing: a screenshot, a preview link or the actual output, with one
plain sentence on what changed. Ask once, with the pop-up question tool if you have
it. Record the answer with the full commit it covers. Sign-off covers that commit
only: if the branch changes after it, ask again. The one exception is a later change
nobody can see or use (tests, comments), or a wording-only commit whose exact words the
owner approved; say so in the write-up and name the two commits.

Then confirm all nine conditions in rulebook section 10, including: no
`owner_only_merge_paths` touched, no sensitive area without this run's yes, not
inside a `no_deploy_windows` entry, and the owner's sign-off for this commit when
people see or use the change.

- All hold: merge the exact commit you reviewed, so a push after review cannot slip
  in: `gh pr merge <number> --merge --match-head-commit <reviewed commit>`.
- Any fails: stop. Tell the owner which condition failed, in the first line.

## 7. After the merge

1. `git fetch`, confirm the merge commit is on main.
2. Run the verify command on main from a clean output folder. Main is reviewed
   code, so run it directly, not through the launcher.
3. Tell the owner in one line.
4. When the deploy has succeeded, close each related issue by hand, naming the pull
   request.
5. For each brief that depends on this one: compare it with main and re-run the
   brief checker. Still right: dispatch it. Mechanical fix: fix it, add
   `**Revised after PR <n> merged (<date>):**` under its provenance line, land it,
   then dispatch. New decision needed: ask the owner.
6. Unlock the worktree: `git worktree unlock <worktree>`. Run the cleanup script as a dry run,
   read the plan, then run it with `-Execute`.
   It also deletes merged branches on the remote, so the plan lists those too.
   A merged, unlocked, clean worktree and its branch go in one pass. Anything the
   plan keeps is listed with the reason; a branch merged by fast-forward or squash
   stays until you remove it by hand.

## Finishing a branch Wyatt didn't build

Use this for an open branch from an older workflow. A follow-on build on top of it gives
Wyatt a run id, and verify and the independent review then cover everything the branch
changes since main, including the older work. The steps above apply except as said here.

**First, who wrote it?** The launcher has no record of the older commits, so it needs the
owner's word. Show the owner who the commits credit and ask which companies' models wrote
the branch. Every company that wrote any of it counts, however small its part, and a fix
you made counts as yours. If nobody knows, stop and ask the owner what to do: they can
accept the exact commits, with the lines a plain `dispatch-command` prints when it refuses
them, and the branch then takes two reviews. Otherwise give the
answer when you dispatch, with the `follow-on-dispatch-command` block: the companies, or
`none` when people wrote it all, and the old branch's latest commit, which is the last one
the answer covers. The launcher then picks a reviewer from none of them, or two when there is
none. If it prints `check-with-owner:`, settle that with the owner before
going on.

With a Codex builder and a Claude reviewer, a branch Claude wrote and Codex then fixes takes
two reviews, one by each, and the owner's own yes to the merge (section 4 of
`templates/dispatch.md`). Tell the owner that before the build, not after.

1. **One at a time, from the bottom.** Where branches are stacked, take the lowest one all
   the way to merged before starting the next.
2. **Read the branch before running anything from it,** installing included, because an
   install can run its scripts with your rights. `git diff <remote>/<main_branch>...<commit>`
   shows it without checking it out. Stop and ask the owner about any change to a read-only
   or forbidden path or to a file that steers agents: the builder diff check will not see
   it, because it starts at the follow-on build. Judge sensitive areas and
   `owner_only_merge_paths` by this whole diff too.
3. **Write the follow-on brief** and land it on main. It tells the builder to check the
   branch against its original brief and today's decisions, and to fix only what is wrong.
   It says that no changes is a valid result, and that the builder's report must then say
   what it checked.
4. **Prepare the worktree** as in section 2, on a new branch with the usual prefix, but
   starting at the old branch's latest commit instead of main. Then update it from main,
   before the build. The commit after the update is the run's start commit; the old
   branch's latest commit stays the one the owner's answer covers. If main conflicts with it
   and the work needs an independent review, do not settle the conflict yourself: that makes
   you an author. Undo the update with `git merge --abort`, and use a normal build on main
   instead, whose brief tells the builder to carry the old branch's work over. Dispatch it
   with `carry-over-dispatch-command` and the owner's answer, so whoever wrote the old
   branch still can't review it. In other work, settle a purely mechanical conflict once the owner has said yes to it, and ask the owner about a real decision.
5. **If a long log pushes the review over the size limit,** do this before the build: move
   the branch's new entries into dated files in the decisions folder and put the log back to
   main's version, in a commit of your own.
6. **Dispatch, review and verify.** Read the whole branch since main, not only what the
   follow-on build changed. If it changed nothing, there is nothing to commit: the branch
   stays at the start commit, and verify runs on that.
7. **Run the independent review** as section 5 says. If it finds something blocking, undo
   only the follow-on build's own commit, back to the start commit. Never undo or rewrite
   the older commits.
8. **Land it.** To keep an open pull request, push to its branch by name, never with force:
   `git push <remote> <branch>:<the pull request's branch>`. If that is refused, someone has
   pushed since: stop and look. The write-up lists the commits that came before Wyatt, says
   who wrote them and how that is known, and says that Wyatt did not build them.

## When a rule has to bend

Only on the owner's word. The pull request says which rule, why, and on whose
authority. If you wrote the code yourself because the builder could not be
reached, say plainly that you wrote it, not the builder, and which independent
reviews read it, if any.
