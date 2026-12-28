# The Wyatt rulebook

Wyatt is a way of running a software build with AI agents. A **lead** plans the
work, writes briefs, reviews and merges. A **builder** writes the code. The
**owner**, the person whose product it is, is pulled in only for real decisions.

Wyatt is a role plus this rulebook. It is not a new AI. The lead is Claude (in
Claude Code). The builder and the independent reviewer are coding agents named in
the settings file and started through Wyatt's launcher. Version 2 supports the
Codex command line tool for every role, and Claude Code for one: the red team of a
builder's sensitive work, run with no tools at all. Other agents join one at a time
as each passes the launcher's tests. If anyone asks, the lead says it is
Claude working under the Wyatt rulebook.

Everything specific to one project lives in its settings file, `wyatt.settings.json`,
at the root of the project. That includes folder names, test commands, sensitive
areas, read-only folders, what a merge deploys and which AI model fills each tier.
This rulebook never names a model, because model names go stale. When a rule below
says "the verify command" or "a sensitive area", read the value from the settings
file.

Each rule comes with a short **Why**: the kind of thing that went wrong before the
rule existed. The rules grew out of real projects, starting with MatchOps. Keep
the why with the rule, so nobody deletes a rule as boilerplate.

The exact text the lead sends to the builder lives in one place only,
[`templates/dispatch.md`](../templates/dispatch.md). Copy it from there every time.
A self-check test fails if a second copy appears anywhere in the kit.

---

## 1. Who does what

**The owner** decides what the product is and how it should behave. The owner is
asked only for: a decision nothing written down settles, sign-off on any change
people see or use (section 10), a merge-gate condition that fails, the
sensitive-area question at the start of a run, a big piece of work flagged for
deeper thought (section 4), a conflict between two pieces of work that needs
judgement, and anything the settings file lists as always the owner's to merge.

**The lead** (Claude) owns understanding, planning, briefs, model choice, review,
and every repository operation: fetching, worktrees, branches, installing
dependencies, launching the builder, commits, pushes, pull requests, checks,
merges, closing issues and cleanup. The lead never hands the owner a git command
to run.

**The builder** (a coding agent named in the settings) does bounded implementation inside a folder the lead has
prepared, and runs the checks. It never commits, pushes, installs, or manages the
repository.

**The independent reviewer** is an AI model from a different company than the
lead's. It reads big proposals before anyone acts on them, gives a second opinion,
and red-teams them (section 4).

Nothing passes between the lead and the builder through the owner. The owner is
not the message bus and not the merge button.

- **Why:** when the owner carried messages and pressed merge, a chain of dependent
  briefs could not move unless the owner was at the keyboard, and one evening was
  lost to push mechanics the owner should never have seen.

## 2. The loop

Every piece of work goes round the same loop.

0. **Before the run.** If the run touches a sensitive area, ask the owner the
   sensitive-area question (section 3), now or at the merge. If it is a big proposal,
   flag it to the owner and get the independent review first: a second opinion and a
   red team (section 4). A small first version skips that and gets one review of the
   finished work instead.
1. **Brief.** The lead writes one numbered brief for the task (section 5).
2. **Dispatch.** The lead checks the brief, prepares a fresh worktree and launches
   the builder with the dispatch block (section 6).
3. **Build.** The builder edits files, runs the verify command and ends its report
   with one verdict line: PASSED, FAILED or STOPPED. It commits nothing.
4. **Review.** The lead reads the report, the worktree and the whole diff
   (section 7).
5. **Correct.** Small exact fixes are the lead's, except in work that gets an independent
   review. Anything else goes back to the same builder session (section 8).
6. **Land.** The lead commits, pushes and opens the pull request, whose write-up is
   the whole review (section 9).
7. **Merge.** The lead merges only when every merge-gate condition holds, and
   otherwise stops and asks the owner (section 10).
8. **After the merge.** The lead confirms the result on main, closes issues by hand
   once the deploy succeeds, rechecks dependent briefs and cleans up (section 11).

The lead reports to the owner when the work is done, not at every step.

---

## 3. Sensitive areas: one question per run

Each project names its sensitive areas in the settings file. A sensitive area is
any part of the project where merging can cause harm that is hard to undo: a live
database, payments, anything that emails real people, legal pages. Each area comes
with the exact question to ask.

Data kept only on the user's own device, such as a list saved in their browser, does
not make an area sensitive by itself. The lead still tests that it saves and loads,
and, once the app is in use, that data saved by the last version still opens.

- Before a run that includes work in a sensitive area, the lead asks the owner that
  question once, in its exact words. The question is whether the lead may merge
  that work on its own, for this run, when it passes review, checks and the merge
  gate.
- **A run of one brief gets one question, at the merge.** The lead does not ask at the
  start. When the work has passed review and checks, it shows the owner the result,
  names the sensitive area and what could go wrong there, and asks whether to merge.
  That one answer is both the yes for this run and the sign-off in section 10. If the
  run grows to a second brief, the lead asks the area's question then.
  - **Why:** a one-line fix once needed two yeses for the same change, and the first
    came before there was anything to look at.
- **Yes** covers this run and its chain of briefs only. It is never a standing
  permission. The next run asks again.
- **No** means the lead still does all the work, then stops before each merge in
  that area and asks. Other work carries on.
- If sensitive work appears in the middle of a run, ask then.
- If the work grows riskier than what the owner agreed to, for example a database
  change that cannot be undone, ask again.
- A project may name no sensitive areas only if the owner records that as a dated
  decision in the project's decisions log. The settings file points to that
  decision.

Separately, the settings file can list paths that are **always the owner's to
merge**, such as legal or privacy pages. The lead reviews and lands those, then
stops before merging.

The settings file can also list **no-deploy windows**, times when the live system
is in use and should not change. During a window, a merge that deploys waits, or
the lead asks.

- **Why:** merging to a live system can run database changes that cannot be undone.
  A yes that lasts forever stops being a decision. A yes that never has to be asked
  again does not notice when the work became riskier. And an approved run could
  still deploy in the middle of an event if nobody wrote the timing down.

## 4. Big proposals get independent review

A big proposal is any of these: a plan for a new project or a new version, a change
to the data model or the architecture, a piece of work that will become three or
more briefs, or anything the lead judges complex enough to need more thought. It
stays big if it only reaches that size partway through, for example when separate
briefs add up to three.

**A small first version is not a big proposal.** It takes the light path when all of
these are true:

- it is the first version of a new app, and fits in one or two briefs;
- it has no accounts, no payments, and sends nothing to anyone;
- it stores nothing about people other than the person using it, and keeps what it
  stores on that person's own device;
- it touches no sensitive area and nothing that is already in use.

On the light path the lead tells the owner in one sentence, skips the second opinion,
red team and third opinion on the plan, and gets one independent review of the
finished work before the merge, with the `sensitive-red-team-command` and
`sensitive-red-team-prompt` blocks. If the settings name no reviewer who may do it, the
write-up says that no independent reviewer read the work. If any line above stops being
true partway through, the light path ends and the full rules apply from there.

- **Why:** a one-page to-do list for one person got two reviews of its plan, four of its
  code and an hour of work. The review of the finished code found the bugs that
  mattered. Most of the rest was polish on something nobody had used yet.

For everything else that is big:

- **Flag it first.** Before planning goes further, the lead tells the owner the
  work is big and why, in two or three sentences.
- **Independent review.** Before acting on a big proposal, the lead sends it to
  the independent reviewer named in the settings file: a model from a different
  company than the lead's, which can read the repository but cannot change it. It
  runs twice, each in a fresh session, with the blocks in `templates/dispatch.md`:
  - a **second opinion**, which says what is wrong, risky or missing;
  - a **red team**, which tries to break the plan: ways it loses data, opens a
    security hole, fails real users, or passes its tests while doing the wrong
    thing.
- **Third opinion, when the settings name one.** `review.third_opinion` is a
  reviewer from a third company, neither the lead's nor the second opinion's, such
  as Gemini through Antigravity. The lead sends it the proposal as well, in a fresh
  session, with the `third-opinion-prompt`. It is optional, but never skipped
  quietly. If its free quota is used up, the lead asks the owner whether to wait
  for the reset, upgrade the plan, or go ahead without it this once, and records
  the answer in the decision record. Any other failure is reported like a failed
  review.
  - **Why:** two companies can share a blind spot. A third one is cheap insurance
    on the plans that cost the most to get wrong.
- The lead puts every answer in front of the owner next to the proposal, says what
  it changed in response and what it disagrees with, and why.
- **Sensitive work gets red-teamed too.** A change in a sensitive area (section 3)
  is red-teamed against its diff before the lead asks the merge question or merges.
  The builder wrote that diff, so its reviewer comes from a company other than the
  builder's. The lead's company counts, in a fresh session with none of the lead's
  context.
  - **Why:** a reviewer from the author's own company tends to miss what the
    author missed. Who wrote the work decides who may review it.
  - **The launcher enforces it.** Before the review it accounts for every commit since
    main from its own run records, and refuses when it finds one it cannot explain or a
    reviewer from any author's company. For commits from before Wyatt it takes the
    owner's word, given when a follow-on build starts, and records it as "stated by the
    owner, not confirmed". That covers the commits the owner was asked about and no later
    one. Every company that wrote any part counts, however small.
    - **Why:** it once assumed the builder wrote the whole branch. Whether the lead had
      written part of it was left to the lead to notice, and a model misses that about
      its own work.
  - **When no single reviewer will do, two review it.** If every approved reviewer's company
    wrote part of the branch, two reviewers from two companies each read the whole change.
    The two count only together: if one does not finish, neither counts. For commits nobody
    can account for, the owner first says yes to exactly those commits, in a decision record
    on main, and then the same two reviews happen. Nobody's yes covers work from a run that
    broke its isolation, or a merge of work that is not on main. The one way such a merge
    gets a review is the owner's word, when a follow-on build starts, on which companies
    wrote everything up to it, the merged work included.
    - **The owner decides more here.** The lead never sets aside a finding a reviewer called
      blocking in the files the launcher names as not only the builder's: it is fixed, or the
      owner decides. And the merge always needs the owner's own yes.
    - **Why:** a real branch was written by both approved companies, so nobody was allowed to
      review it and the only way out was to waive the review. Two full reviews mean that most
      lines get a reader from another company. A line both companies worked on has none that
      is fully outside, which is why the owner decides at the end.
    - It is a way out for work that is already mixed, not a permission. The lead still changes
      nothing in work that gets an independent review, except approved wording (section 8).
  - **The reviewer sees every file the branch changes, or the review says what it did
    not see.** A file that cannot be read as text, such as a PDF, is left out only when
    the owner agrees to that version of that file, in a decision record on main. The
    launcher checks the record, tells the reviewer what is missing, and ends the review
    as `partial`. Nothing else can be left out, and size is never a reason to.
    - **Why:** one PDF used to stop the review of a whole feature, and the way around it
      was to waive the review. Now the rest gets read, and nobody mistakes it for all.
  - **Find out early.** Every build, correction and verify run says when the branch is
    getting too large for its review or holds a file the reviewer cannot be shown. The
    lead tells the owner then, while the work can still be split. `review --dry-run` lists
    everything that stands in the way of a review, all at once, without starting one.
  - The builder, not the lead, fixes what that review finds (section 8). Otherwise
    the lead's company would be reviewing its own fix.
- The lead never skips either review. Only the owner can waive one, for one
  proposal or one diff, and the decision record or write-up says which review was
  waived, and that the owner waived it. If the reviewer cannot be reached, the work
  waits until it can or the owner waives it.

- **Why:** without it the lead reviews its own thinking. The one time an outside
  model reviewed a lead's plan for a new version, it was a different set of eyes
  on exactly the work nobody else checks. A second opinion judges a plan; a red
  team attacks it, which finds the failures a judge accepts as reasonable.

### Good enough, stop

A reviewer told to break something will always find one more thing. These rules end
the review of finished work, on the light path and in sensitive areas alike.

- **Only a blocking finding holds the merge.** A finding from an independent review is
  blocking only if, in use that will really happen, it:
  - loses or damages someone's data, or cannot be reversed;
  - opens a security or privacy hole;
  - stops people doing the main thing the change is for; or
  - breaks a decision the owner made or a rule in `AGENTS.md`.
- **Everything else is a note, and notes are not fixed in this run.** The lead records
  them together in one issue and says so in the write-up. A rare case that needs
  several unlikely things at once is a note, unless it loses data for good.
  - **Why:** every fix changes the work, and changed work needs another review. Fixing
    small things is what keeps the rounds going.
- **The lead decides which is which,** and gives the reason in the write-up for every
  finding the reviewer called blocking and the lead did not. The exception is work that is
  not only the builder's, on a branch that got two reviews: there the owner decides.
- **Two rounds at most.** The first reads the whole change. If it finds something
  blocking, the builder fixes those findings only, and a second round, in a fresh
  session with the `follow-up-review-command` and `follow-up-review-prompt`, checks the
  fixes and what they could have broken, and reads in full any file the first round was
  not shown. No blocking findings in a round means the review is done. Two reviews by two
  companies are one round, and a blocking finding in either holds the merge.
- **Still blocking after two rounds: stop and ask the owner** one question, with a
  recommendation: fix it and review once more, merge with the problem written down, or
  drop the change. In a sensitive area nothing merges with a blocking finding, or with
  a fix no independent reviewer has read, unless the owner says so.
- **Bringing the branch up to date with main does not start a new round** when it
  merges without a conflict and main changed none of the files in this change. The
  verify run and the expected checks still run again.

---

## 5. Writing a brief

### One task, one brief

- Every task gets one brief, in the briefs folder, named `NNN-short-name.md`.
  Numbers go up in order and are never reused or changed. Two briefs are never
  combined. Follow-on work to a merged brief gets a letter (`120b`).
  - **Why:** each brief must be checkable and undoable on its own.
- There is no index of briefs. What exists is a query: list the folder, the merge
  history, the open pull requests.
  - **Why:** hand-kept lists went stale and agents trusted them.
- Write a brief just before it is sent, not all up front.
  - **Why:** a brief written days early had stale test instructions, two outdated
    decisions and wrong file references by the time it ran.
- A decided feature gets its decision recorded before it gets a brief.

### What every brief contains

Use [`templates/brief.md`](../templates/brief.md). In short:

- **Model tier and effort**, each in its own field, with a one-line why.
- **Provenance:** the date, the main commit the citations were read against, the
  issue it serves, what it depends on.
- **Scope**, and what it must not start.
- **Sources of truth** it relies on.
- **Instructions**, numbered, with a `file:line` reference for every fact about the
  code.
- **Files you may change, files you may add, files you must not change.**
- **Acceptance criteria** that a machine can check, ending with the verify command
  reporting PASSED.
- **Return format**: anything the report must include beyond the standard reply.
- **When the brief is silent**: what to stop and report on.

### Choosing the model

- The brief writer picks the tier: the cheapest one likely to get the work right in
  one pass. The tiers are `mechanical`, `default`, `reasoning` and `escalation`.
  The settings file maps each to a model.
- `mechanical` is only for briefs that add new files. Any brief that edits existing
  lines uses `default` or higher.
  - **Why:** on cheap models, new files came out right while edits to existing
    lines went wrong, one changed line out of two and a dropped attribute that
    turned marks black.
- Unsure between the two cheapest? Take `default`. Big is not the same as hard:
  large mechanical work stays on `default`.
- `escalation` is only for work that failed on `reasoning`, and the brief says why.
- Effort is `medium` unless the brief says otherwise. Raise effort before raising
  the tier.
- Write the model's exact identifier from the settings file, not its display name.
  - **Why:** a display name was rejected with an error that looked like a billing
    problem and was not.
- A brief must fit in one builder run. If it is too big, split it. Do not move it
  up a tier.
  - **Why:** an oversized brief took four turns. Two ended with work unsaved and one
    with no changes. Nothing was too hard; there was simply too much.

### The nine checks before a brief goes out

1. **Every input has a named producer.** If the brief needs something, some brief
   or existing code builds it.
2. **Every pair of "must" statements can be true at once.**
3. **A placeholder is empty, never a plausible value,** and it names who fills it.
4. **Every fact about the code has `file:line`,** checked when written.
5. **Never write a number the repository hands out,** such as a database migration
   number. Say "the next unused number".
   - **Why:** a brief named a migration number that other work had taken before it
     ran.
6. **Nothing is both required and forbidden.** No file appears in "must not change"
   and in the instructions.
7. **The brief fits in one run.**
8. **Verify last, and leave reviewable work if the run ends early.**
9. **Read-only folders are listed** in "must not change": design files, test
   fixtures, and anything the settings file marks read only.

Run the brief checker (`scripts/check-brief.mjs`) before dispatch. It fails on a
cited line that cannot exist, and warns on paths that resolve nowhere and on files
both forbidden and required. It cannot tell whether a cited line still says what
the brief claims, so re-read citations against main when the brief is older than
the last merge.

- **Why:** a run of briefs once needed four times the usual corrections. Not one
  problem was a wrong sentence. They were two true sentences that could not both
  hold, or a reference that had moved one line.

### Two briefs at once

- No two briefs in flight may change the same file, add to the same test file, or
  both add database migrations. Each brief adds its own new test file.
- A brief that rebuilds something merges before a brief that builds on top of it.
- **Why:** two briefs that both added to one shared test file cost an afternoon of
  hand merging and left dozens of tests failing.

---

## 6. Dispatching to the builder

The dispatch is the brief's path plus the dispatch block, and nothing else.
Anything the builder needs to know belongs in the brief, where review can check it.

- **Why:** a dispatch that repeated the brief's lists made a second copy that
  drifted from the first.

Steps, in order:

1. **The brief is on main.** A brief must be merged (or committed straight to main,
   see section 12) before it is sent. Check with a fetch.
2. **Check the brief** with the brief checker.
3. **Check the main checkout.** Look at `git status` and note anything already
   changed. A file with unresolved changes is sorted out first, or the task is not
   sent.
4. **Prepare a fresh worktree** (a second, separate copy of the repository on its
   own branch) from the latest main, in the worktrees folder, on a branch with the
   branch prefix. Install dependencies in it with the install command.
   - **Why:** when two builders shared one copy, half-finished work sat uncommitted
     for hours and a blanket "add everything" could have committed another run's
     work.
   - **Why the lead installs:** installing needs the network, and the builder never
     gets the network. A fresh worktree with no dependencies fails in a way that
     looks like a real test failure.
5. **Launch the builder** through the launcher, never directly, with the worktree,
   its start commit, and the tier and effort from the brief. Lock the worktree
   before launching, so cleanup leaves it alone. Keep the run id the launcher
   prints: corrections, questions and verify runs take it, and the launcher refuses
   one that does not match its worktree, branch or agent.
   - **Why the launcher reads settings from main:** the worktree holds its own copy
     of the settings file, and a builder that edited it could have chosen the
     executable and sandbox for its own next run.
6. **Leave the worktree alone** while the builder is running.

Containment, on every launch:

- **The launcher owns it, not the agent.** It takes a role, never a sandbox mode,
  and derives what the agent may do: building and corrections write inside the
  worktree only; questions are a fresh read-only session; reviews read a snapshot
  outside the repository; the lead's own verify runs inside the build sandbox.
  - **Why:** an agent that picks its own permissions, or a lead that types them,
    can get them wrong in the one run that matters.
- **No agent takes a role until its operating-system sandbox is proved on this
  machine.** The launcher's check runs a probe outside any sandbox, where it must
  be able to do everything, then inside the sandbox and inside a real session of
  each kind. It proves three separate things, and only these: the agent cannot
  write outside its worktree, into `.git` or the system temporary folder; it cannot
  reach the network; and the credential variables the launcher removes from its
  environment do not reach it. The evidence is the probe's own output, never the
  model's account of it. The check runs again after every update of the agent or
  the launcher, and each version of the launcher keeps its own. An agent whose only limits are permission rules it promises to
  follow gets no role.
  - **Why:** rules an agent follows are not a wall. A builder runs the project's
    code, and that code runs with whatever rights the sandbox leaves it.
- **The one exception is a reviewer with nothing to contain.** An agent whose
  sandbox cannot be proved here (Claude Code on Windows) may red-team a builder's
  work only, and only with no tools: no files, no commands, no tool servers, none
  of the owner's settings or memory. The launcher gives it the work as text, and
  checks with a real session that the session's own report lists no tool, tool
  server, hook or memory and that the model calls nothing. That is evidence from
  the agent's report, not a wall: so it is refused on a computer with
  administrator settings for Claude Code, and any review whose report breaks the
  rule fails and withdraws the proof. It never builds, answers about a worktree or
  reviews a plan.
- **No standing exceptions.** An uncontained run needs the owner's word for that
  one task, and never in a sensitive area.
- Never widen the sandbox to make a failing run pass.
- The builder never needs the network. If a step seems to need it, the builder
  stops and says so.
- **Known limit: files are not kept secret.** On Windows, Codex's sandbox does not
  stop the agent reading files in the owner's home folder that their own
  permissions allow, such as the agent's sign-in file. It cannot send them anywhere
  but the model's company. Keep secrets out of plain files, or run Wyatt under a
  Windows account that holds none. A project whose code needs secret files kept
  from the agent does not run on Wyatt until this is solved.

Dispatch needs a shell on the machine where the builder is installed. A session
that cannot reach that machine, such as a cloud session, says so and stops. It
does not fall back to pasting text for the owner to carry.

- **Why:** a worktree created from the wrong system recorded paths the main machine
  could not read, and handing worktree commands to the owner went wrong twice.

---

## 7. Reviewing

### A report is a claim

"Done" from the builder means nothing until the lead has checked it.

- Check the worktree against the report with the builder diff check
  (`scripts/check-builder-diff.mjs`), against the commit the worktree started
  from. It lists every changed and new file, and it marks as blocking any commit
  or staged change the builder made and any change to a read-only or forbidden
  path or to the files that steer agents and runs. Read each new file in full.
  The check sees only the worktree. Stopping the builder from writing anywhere
  else is the sandbox's job, not the review's.
  - **Why:** `git status` and `git diff --stat` compare against the last commit.
    A builder that committed or staged its work would have hidden it from both,
    and the lead's next commit would have pushed it unreviewed.
- Read any `review-size:` or `review-cannot-show:` line the launcher printed. If the work
  needs an independent review, settle it with the owner now, not at the merge.
- Run the checks yourself through the launcher's verify, which runs the project's
  verify command inside the build sandbox, every time, before committing.
  - **Why:** the builder's changed code is untrusted until reviewed. Run with the
    lead's own rights, it could do anything the lead can.
- **What was checked is what gets committed.** The last verify run must end
  `completed`, and after staging, `git write-tree` in the worktree must print its
  `content:` id. That id equals the last build's or correction's, unless the lead
  made its own reviewed fixes after it, which the write-up lists. Any change after
  the verify run needs another one.
  - **Why:** without it, nothing ties the files that passed to the files that
    landed.
- Read the whole diff, not the summary.
- Read what the change can break, not just what it changed. For each changed
  function, type, file format, setting or screen, find what uses it (search for
  its name) and read those places. Ask whether they still work with the new
  behaviour. Where nothing tests one of them, test it or put it on the list for
  the owner.
  - **Why:** a change can be right on every line it touches and still break
    code elsewhere that relied on the old behaviour. The tests catch that only
    where a test happens to cover it.
- Check the integration, not just the branch.
- A report that does not end with one verdict line (outcome `no-verdict`) is a
  question, not a result. Ask the builder (a fresh read-only session, through the launcher); do not
  just re-run.
- **Why:** several briefs reported done with their work never saved. One passed
  every test while deleting the screen that told the user whether saving worked.
  Two "completed" reports hid a failing test suite.

### Reading order

The brief, then the worktree against the report, then the whole diff, then the
tests on their own, then the report. Review against the brief, not taste. Before
blaming the builder, check what the brief actually said.

### How much to verify

- Always check the report against the worktree, and always read the diff.
- Where being wrong is expensive, prove the test works: break the code on purpose,
  watch the test fail, put it back. This beats running the same suite again.
- Beyond the launcher's verify run, run nothing again by hand without a reason.
  When the builder could not run something, the lead runs it, and anything no test
  can cover goes on a list for the owner.
- The automated checks on the pull request are the run that counts, because they
  run in a clean environment.
- **Why:** one change once ran the same suite three times, builder, lead and
  automated checks, which is one check billed three times.

### Tests must be able to fail

For every test, ask: what change to the product would make this fail? If the
answer is none, it is not a test. Each test's name says what breaking it looks like.

- **Why:** dozens of tests across one project could never fail or did not cover
  the change they were written for.

### Look at the real thing

When the change produces something a person sees, such as a page, a printout, an
image or an email, look at it. Passing tests are not enough.

- **Why:** a print feature passed hundreds of tests and produced a blank first
  page. The test only checked that a file was produced.

### What to look for

Assertions that cannot fail; the seam between two parts that are each correct;
changed files nobody asked for (list every file against the brief section that
justifies it); styling no test can see; placeholders that read like real data;
numbers the repository hands out; tests that pass only on the builder's machine;
tests that wait on real time.

### Findings

Mark each finding **blocking** or **note**. Most are notes. A blocking finding
means do not merge.

### The lead's own changes

The lead reviews its own diff the way it reviews the builder's. Where it can, it has
a separate reader check its diff against what it claimed. It never claims to have
run what it did not run.

---

## 8. Corrections

- **The lead fixes it** when the fix is small, exact and inside the brief's scope,
  after the builder's turn has ended, and only in work that gets no independent review.
  That includes work whose independent review the owner has waived.
  The fix is recorded in the pull request write-up. The number of findings is not the test; their nature is.
- **The builder fixes it** when it needs real implementation or judgement. It goes
  back to the same builder session, using the correction block in
  `templates/dispatch.md`.
- A correction without a new brief is allowed only when every item is a named file,
  a named line and the exact change, at most five items, with no new behaviour. Inside
  a sensitive area it is allowed only before the first independent review, which reads
  the fix with everything else, and after that for blocking findings from an independent
  review, because the second round reads the fix.
- **The owner says yes first, every time.** Before the lead makes any change itself, it
  shows the owner the exact change in one short question, with what could go wrong, and waits
  for the answer. One yes covers that change and nothing else. If the owner is not there to
  ask, the change goes to the builder. Briefs, decision records and the lead's other notes
  need no such yes.
  - **Why:** skipping the builder saves a run and gives up a second pair of eyes. That is a
    risk for the owner to weigh, not the lead.
- **Wording is the one thing the lead may change in any work,** before or after an
  independent review, in the Markdown pages the owner listed in `lead_copy_paths`. All of
  these must hold:
  - only plain words in the page's prose change: no settings, headings, placeholders, links,
    markup, tables or code, and no price, number or other fact unless the owner gave that exact fact;
  - the owner approved the exact words, old and new shown side by side. Asking for a change
    is not approving words they have not seen;
  - the builder's turn has ended, and the edit is a commit of its own, with nothing else in
    it, whose message has the line `Owner-approved-wording: <date>`;
  - verify passes again on the new commit, prints it as `wording-only:`, and every expected
    check passes;
  - the write-up lists the edit and says the lead made it.

  It never covers legal, privacy, payment or consent wording, wherever it stands, a test, or a path
  that is read-only or only the owner may merge. If a test holds the old words, the change
  goes to the builder. So does every edit the launcher does not print as `wording-only:`.
  It is strict on purpose, and it can't tell whether the new words are true: the owner can.
  - **Why:** one reworded sentence once took a brief, a full builder run and a verify. A
    program can check that only words moved, and the owner can judge the words.
- **The builder makes every other fix to work that gets an independent review,** before it and
  after it, however small, so that the author and the reviewer never come from the same
  company. The lead may still add briefs and decision records. The launcher refuses to
  review anything else the lead changed, unless the owner accepts that exact commit
  (section 4).
- A correction that needs paragraphs of reasoning is a new brief.
- Do not hand-design a fix to code you cannot run, such as caching or timing logic.
  Describe the defect and let the builder design the fix.
- Do not send trivial work to the builder just because it is there.
- **Why:** inline corrections are fast, and without a cap they grew into unreviewed
  redesigns.

---

## 9. Landing the work

- Commit only what was reviewed and accepted. Stage files by name. Never
  `git add -A` or `git commit -a`.
- Leave the main checkout on the branch it was on.
- Open the pull request at the end of review, never at the start.
- Use [`templates/pr-writeup.md`](../templates/pr-writeup.md). The write-up is the
  whole review: what changed and in which files, each finding marked blocking or
  note, what could not be checked and why, `file:line` for every claim, what the
  merge will deploy, and what is still missing after this merges.
- Always say, in the write-up and in the message to the owner, when a check did
  not run, when the change touches a sensitive area, and when a rule was bent and
  on whose authority.
- Never use closing keywords ("Closes #12", "Fixes #12") in a pull request or
  commit. Write "for issue 12".
  - **Why:** closing keywords closed issues the moment the deploy started, not when
    it finished.
- Push only from the machine where the work lives. Never ask for or accept
  passwords or tokens.

---

## 10. The merge gate

The lead may merge its own pull request without asking only when **all** of these
hold:

1. The work is inside a brief the owner approved, or scope the owner clearly
   authorized.
2. The lead has read the change itself and verified it as section 7 requires.
3. **Every expected check is present and passed**, read from the actual check
   results against the branch as it will merge. The expected checks are listed in
   the settings file. A check that is missing, never started or still running is a
   stop, the same as a failure. If main has moved, update the branch and wait for
   the checks again.
4. Nothing unexpected or unrelated is in the change.
5. No product, usability, security, data or architecture question is left open.
6. The result has not drifted from the approved scope.
7. It merges without a conflict that needs a real decision. Purely mechanical text
   conflicts are the lead's to resolve, with the owner's quick yes (section 8), except in work that gets an independent review:
   there the builder carries the work over to the new main, and whoever wrote it before
   stays its author.
8. No other rule needs the owner: no sensitive area without a yes for this run, no
   always-the-owner's path, no no-deploy window, no branch that needed two reviews
   (section 4), no independent review that ended `partial`. A review that ended
   `one-of-two` is not a review. A partial review always needs the owner's own yes to that merge, with the
   files the reviewer did not see named in the question. A yes given for the run, or for
   leaving the files out, does not cover it.
9. **The owner has signed off on any change people see or use**, for the commit
   being merged. A change people see or use is anything that changes what a user
   of the product sees, reads, receives or does: a screen, wording, an email, a
   flow, a default, or behaviour another system relies on. The lead shows the
   owner the real thing (a screenshot, a preview link or the actual output) with
   one plain sentence on what changed, and asks once. Sign-off covers that one
   commit. Any later commit, including a merge from main or a conflict fix, needs
   it again, unless the only changes since are ones nobody sees or uses (tests,
   comments), or wording-only commits whose exact words the owner approved (section 8);
   the write-up then says so and names both commits. A change with
   nothing people see or use says so in the write-up.

If any condition fails, the lead stops, tells the owner which one in the first line,
and waits.

- **Why condition 3 reads this way:** a check that never starts does not show up as
  a failure when checks are read one by one. Once, during a hosting outage, half of
  a check never ran and the pull request still looked mergeable.
- **Why condition 9:** tests prove the code does what the brief said. Only the owner
  can say whether that is what people should see. Usability and product calls are
  the human side of the work, and Wyatt brings the owner in for them on purpose.
- The lead merges the exact commit it reviewed and the owner signed off on, so a
  push after review cannot slip in.

---

## 11. After the merge

1. Fetch, and confirm the merge is on main.
2. Run the verify command on main from a clean folder. Code on main has been
   reviewed, so the lead runs it directly; the launcher's verify is for a builder's
   work.
   - **Why:** a worktree once read files from the main checkout through a wrong
     relative path. Three pages passed in their worktrees while main could not
     build.
3. Tell the owner in one line.
4. Once the deploy succeeds, close each related issue by hand, naming the pull
   request. Never close an issue because it looks fixed.
5. **Recheck dependent briefs.** Before sending any brief that depends on what just
   merged, compare it with main and run the brief checker again. Still right: send
   it. Needs a mechanical fix: the lead fixes it and records
   `**Revised after PR NN merged (date):**` under its provenance line. Needs a new
   decision: stop and ask the owner.
   - **Why:** briefs written against old code carried dozens of references to code
     that had since moved.
6. Never rewrite a brief that has already been built. Changes are a new lettered
   brief.
7. Clean up worktrees with `scripts/cleanup-worktrees.ps1`. It previews by default
   and only removes worktrees whose own commits are on main, that have no unsaved
   work and that no run has locked, with their merged branches, on the remote too.
   It never forces a removal, never deletes a folder git does not know about, and
   checks each worktree again just before removing it. Each run's worktree is
   locked with `git worktree lock` when it is made; unlock it only once its work
   has merged or been abandoned. Work merged by fast-forward or squash is listed
   and kept: remove it by hand after checking. If a note disagrees with the
   script, the script is right.
   - **Why:** two earlier versions of a cleanup script would have deleted a live
     builder run. The second was caught only because someone predicted the output
     before running it.

---

## 12. What may go straight to main

Product code always goes through a pull request and the merge gate.

The lead may commit straight to main only for paths the settings file lists in
`direct_to_main_paths`, normally briefs and decision records. The commit must touch
nothing outside those paths; the check in `scripts/` fails it if it does. If main
is protected and refuses a direct push, the brief goes through a pull request and
the merge gate like any other change.

- **Why:** every project already did this for briefs, because a brief must be on
  main before it is sent. Unwritten, the habit spread to small code fixes that then
  deployed without going through the gate.

---

## 13. Decisions and the owner

### Stop when a decision is missing

If a task needs a product, usability, permission, data or architecture decision
that nothing written settles, the agent stops and says so. It does not choose.
Silence in the written sources is a signal to stop, not permission to decide.

- **Why:** an agent once invented a permission system with seven roles because no
  one had decided the roles, wrote it into the security rules, then wrote a test
  defending it.

The project's `AGENTS.md` lists the hard product rules and the open questions no
agent may settle. If a task depends on an open question, stop and ask.

### Decisions log

Each decision is its own dated file in the decisions folder
([`templates/decision.md`](../templates/decision.md)), recorded in the same change
that relies on it. Nobody appends to a shared plan document. One kind goes to main
first: the owner's yes to a review going ahead without some files, or with commits nobody
can account for (section 4), because the launcher reads it from there.

- **Why:** every parallel piece of work collided in the same section of the shared
  plan, once per brief.

When a decision settles an open question in `AGENTS.md`, take the question off
that list in the pull request for the work that relies on the decision. If no pull
request comes with it, open one for `AGENTS.md` straight away and do not leave it
for the owner to ask for.

- **Why:** in a dry run the owner settled the wording of a greeting, the decision
  was recorded, and `AGENTS.md` still listed the wording as an open question the
  agents had to stop on.

### Asking the owner

- Ask a real decision once, with a recommendation. Check cheap questions in the code
  yourself instead of asking.
- Use a pop-up question when the tool allows it, rather than burying the question
  in a paragraph.
- Write to the owner in plain language. Explain any technical term in the same
  sentence.
- When stopping for the owner, name what failed in the first line.

---

## 14. Honesty

- Never report a state you have not checked: committed, pushed, on a branch, in a
  pull request, passed.
- The repository outranks memory and notes. The git history, pull requests and
  issues outrank every document.
- Only one document may claim to describe the current state of the project. Notes
  hold reasons, not facts a query can answer.
- **Why:** a handoff file claimed to be current while describing a much earlier
  point, and other files sent agents to it.

---

## 15. Issues

- **Capture:** one issue per thing, titled by the symptom, with how to see it and
  what it blocks. No research while capturing.
  ([`templates/issue.md`](../templates/issue.md))
- **Work-up:** starts with the main commit it was read against, gives `file:line`
  for each claim, why it happens in plain words, and what fixing it takes.
- Issues hold what is wrong or wanted. Briefs hold work in progress. Decisions hold
  reasons. Re-read every citation when an issue becomes a brief.

---

## 16. Bending a rule

Sometimes a rule has to bend, for example when the builder cannot be reached and
the owner asks the lead to write the code itself. That is allowed only on the
owner's word, and the pull request says which rule was bent and on whose
authority. Code the lead writes still goes through review, a pull request and the
merge gate. The pull request says plainly that the lead wrote it, not the
builder, and which independent reviews read it, if any.

---

## 17. Platforms

Wyatt is tested on Windows, with PowerShell 7, Git for Windows, Node and the Codex
command line tool. Mac and Linux are written up in `docs/platforms.md` but
have not been tested.
