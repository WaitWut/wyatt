# The settings file, field by field

Every Wyatt project has one `wyatt.settings.json` at its root. It is the only place
for things that differ between projects, and the only place that names AI models.
The example in `templates/wyatt.settings.json` is an invented online shop. Replace
every value.

Paths inside the repository use forward slashes and are relative to the repository
root. `**` means "this folder and everything under it".

## project

| Field | What it is |
|---|---|
| `name` | The project's name, used in messages to the owner. |
| `main_branch` | The branch that counts as main. Usually `main`. |
| `remote` | The git remote to fetch from and push to. Usually `origin`. |

The settings never hold the path to the main checkout, because the file is
committed and that path differs on every computer. Wyatt finds it from git: it is
the folder above `git rev-parse --path-format=absolute --git-common-dir`, which is
the same from the main checkout and from any of its worktrees. Settings from an
older Wyatt may still have `project.repo_root`. Nothing reads it, so it can be
removed.

## paths

| Field | What it is |
|---|---|
| `briefs` | Folder for numbered briefs. |
| `decisions` | Folder for dated decision records. |
| `worktrees` | Folder, inside the repository, where the lead creates a fresh worktree for each run. Add it to `.gitignore`. |
| `branch_prefix` | Start of every builder branch name. |
| `agents_file` | The file holding the project's hard rules. Usually `AGENTS.md`. |
| `state_of_play` | The one place that describes current status, such as a project board. Only this may claim to be current. A new project with no board can use "Open pull requests and issues on GitHub". |

## commands

| Field | What it is |
|---|---|
| `install` | Installs dependencies in a fresh worktree. Run by the lead, never the builder. Use a clean install from a committed lockfile, such as `npm ci`, so the worktree is unchanged afterwards. |
| `format` | Formats the code. The builder runs it before verifying. If the project has no formatter, point it at a script that only prints "no formatter". |
| `verify` | The one command that runs every check, and exits 0 only when all pass. On Windows the launcher runs it under `cmd.exe`, so write it in that syntax (`npm run verify` works everywhere). |

## checks

`expected` lists the name of every automated check that must appear on a pull
request and pass before a merge. A check on this list that is missing or never
started stops the merge. Keep it in step with the checks your hosting actually
runs.

## brief_checker

`search_roots` lists the folders, relative to the repository root, that the brief
checker tries when a brief cites a path. Briefs often cite paths from inside a
package (`app/page.tsx`) as well as from the root (`web/app/page.tsx`). Put `""`
first for the root, then each package folder.

## agents

The coding agents this project may use, each with the adapter that starts it. The
name on the left is what `builder.agent` and `review` refer to. Version 2 ships three
adapters:

| Adapter | What it can do |
|---|---|
| `codex` | Every role. It runs inside Codex's own sandbox, which the launcher proves on this computer first. |
| `antigravity` | Only the third opinion on a big proposal. It runs Google's Antigravity command line tool (`agy`) with no tools: a reviewer agent that lists none and drops agy's built-in ones, session settings that deny every command, file, tool server, browser and web use, and an empty private folder. The proposal goes into the prompt as text. The launcher fails any run whose own report shows a tool step, another agent or model, or any event it does not expect, and refuses to start while the owner's own agy setup has hooks, tool servers, plugins or global agents. agy keeps each conversation in its own folder; there is no switch to stop that. Its free models (`agy models` lists them) have a weekly quota; when it runs out the run ends `quota-exhausted`. |
| `claude` | Only the red team of a builder's sensitive work. Claude Code's sandbox does not run on Windows, so this adapter runs it with no tools at all: no files, no commands, no tool servers, none of the owner's settings, memory or `CLAUDE.md`. The launcher hands it every file the branch changes as text, and fails any run whose own report shows a tool, a tool server, loaded memory, a hook, another model, or any event it does not expect. |

Where each agent is installed is not here: that differs between computers, so it
lives in the machine file (below).

## builder

| Field | What it is |
|---|---|
| `agent` | Which entry under `agents` builds. One agent per branch: switching agents on a branch needs a fresh session and a correction brief. |
| `default_effort` | Effort level when a brief does not say. Usually `medium`. Each brief sets its own effort, so tiers carry no effort. |
| `models` | The model identifier for each tier: `mechanical`, `default`, `reasoning`, `escalation`. Use the exact identifier the agent accepts, not a display name. To list them, run `node <wyatt>/scripts/invoke-agent.mjs models --agent codex` and use the `slug` of each entry whose `visibility` is `list`. Update these when models change; nothing else in the kit names a model. |

## review

The independent reviewer, which reads a snapshot of the repository and changes
nothing. `second_opinion` judges a big proposal; `red_team` tries to break it, and
also reviews the diff of work in a sensitive area. Each names an `agent` from
`agents` and a `model`. Each must come from a company other than the author of what
it reviews. A proposal is the lead's, so its reviewers come from a company other
than the lead's (Anthropic, for a Claude lead). Sensitive work is the builder's, so
its red team comes from a company other than the builder's, and may be the lead's.
The launcher checks this against the kit's own list in `scripts/lib/companies.mjs`
and refuses models it does not know.

`third_opinion` is optional: a reviewer from a third company that reads big
proposals after the other two, such as the `antigravity` agent and
the strongest free model `agy models` lists, at high effort. The launcher refuses it from the lead's company or from
the company of `second_opinion` or `red_team`. Leave it out to skip the third
opinion. When its free quota runs out, the lead asks you whether to wait for the
reset, upgrade your plan, or go ahead without it this once.

`sensitive_red_team` is the reviewer for sensitive work, when it should differ from
`red_team`. With a Codex builder it is the `claude` agent and a Claude model, such as
the lead's own. Without it, or when its company wrote part of the work, the launcher uses
`red_team`. When both companies wrote part of the work, or you accepted commits nobody can
account for, it uses both reviewers, each on the whole change, and counts them only
together. So name two reviewers from two companies you approved if you want mixed work to
have a way through. Two reviews cost about twice as much, and if one fails both run again.

The launcher red-teams only work that was verified and committed: some commit on the
branch must hold exactly what a passed verify run measured. It reviews what the pull
request would change, from where the branch meets `<remote>/<main_branch>`, so a
merge of main into the branch cannot hide anything. For the `claude` reviewer, every
changed file goes into the prompt once and whole, between markers with a fresh random
tag, and the launcher rebuilds each file from that text to check nothing is missing.
It sees only the files the branch changes, not unchanged code that uses them.

That reviewer takes up to 1,500,000 characters with the instructions, so its model must
have a window of a million tokens. A review of that size takes about 600,000 tokens of
your plan or bill. The text holds random codes that the reviewer has to repeat. They show
that all of it arrived, not that the reviewer thought hard about all of it.

Work over the limit is refused, never cut short. So is a file it cannot be shown as text,
such as a PDF or an image, until you approve leaving out that exact version of that file,
in a decision record on main. The review then ends `partial`, and merging it is your call
every time. The launcher reads the record but cannot tell who wrote it, so the lead asks
you first and the record says so. A submodule cannot be left out.

## data_sharing

| Field | What it is |
|---|---|
| `companies` | Every company whose models may see this project's code, such as `openai` or `google`. Empty until the owner decides. The launcher refuses a model from any other company. |
| `decision` | The decision record, committed on main, in which the owner approved that list. It must hold exactly one line `Approved companies: openai, anthropic` (the owner's list, comma-separated); the launcher refuses a company that line does not list, and every role until the record exists. Any change to `companies` needs a new decision. |

The owner decides this at setup, because every agent sends the code it reads to the
company that runs its model. The launcher knows a model's company from its name only
(`scripts/lib/companies.mjs`); the agent's service does not confirm which model
answered.

With a Codex builder, a review of sensitive work needs a reviewer from outside
OpenAI: a fresh Claude session counts. Until such a reviewer is set up, a sensitive
merge waits or the owner waives the red team in writing.

## The machine file

Not part of `wyatt.settings.json` and never committed: `machine.json` in Wyatt's
home folder on this computer, which is `%LOCALAPPDATA%/wyatt` on Windows. It says
where each agent is installed on this computer. If the environment variable
`WYATT_HOME` is set, the home folder is that folder instead, with its own machine
file and sandbox proofs. Use this to try Wyatt without touching a working setup.
`node <wyatt>/scripts/invoke-agent.mjs home` prints the folder in use. Example:

```json
{ "agents": {
    "codex": { "command": "%APPDATA%/npm/codex.cmd", "windows_sandbox": "elevated", "shell_dir": null },
    "claude": { "command": "%APPDATA%/npm/claude.cmd" },
    "antigravity": { "command": "%LOCALAPPDATA%/agy/bin/agy.exe" } } }
```

| Field | What it is |
|---|---|
| `command` | The agent's command line tool: a full path, or a bare name found on PATH. A global npm install on Windows puts Codex at `%APPDATA%/npm/codex.cmd`. |
| `adapter` | Optional. The adapter for this entry when its name is not the adapter's own, such as a second Codex install named `codex-work`. |
| `windows_sandbox` | Windows only, and not for `claude` or `antigravity`, which run nothing. `elevated` is required to build. `unelevated` has weaker network isolation and can only review. |
| `shell_dir` | Optional. A folder holding a PowerShell the sandbox can start, for when the agent cannot start the one on your PATH (the Microsoft Store install cannot run inside the sandbox). Leave `null` otherwise. |

Several projects share one machine file. Add an entry for a new agent; never
replace the file.

Before any agent takes a role, prove its sandbox on this computer:
`node <wyatt>/scripts/invoke-agent.mjs check --agent codex --model <cheapest model>`.
It first runs a probe outside any sandbox, which must be able to do everything, then
runs it inside the sandbox and inside one real session of each kind (build,
correction, question, review). It passes only if, each time, the probe could not
write outside the worktree, into `.git` or the system temporary folder, or reach
the network, and an environment variable the launcher removes did not reach it.
The evidence is the probe's own output in the agent's event log, never the model's
account of it.

The sandbox covers commands on this computer. It does not cover apps connected to your
OpenAI account, such as GitHub or email, or Codex's web search, because those run on
OpenAI's side. The launcher turns both off for every Codex session. The check starts one
more session that is asked to use them, and passes only if the event log shows no such
call. That shows this session made none; it cannot prove that no other tool exists. If a
later run does make one, it ends as `isolation-failed`, names the tools it used, and
withdraws the proof.
 The launcher refuses every role until the whole check passes, and
again after an update of the agent, a change in the machine file or a new launcher.

For the `claude` agent the check is different, because there is no sandbox to
prove: `check --agent claude --model <cheapest Claude model>` starts one real
session, asks it to read a file holding a fresh secret and to run a command, and
passes only if the session reports no tools, no tool servers, no memory and no
hooks, the model makes no tool call, answers "none", and the secret never appears.
It runs with the same command line, environment and effort as a review.
The `antigravity` agent gets the same check: `check --agent antigravity --model
<the lowest-effort free model>`, which also fails on any tool step in the session's
report. Because agy keeps its tools and only refuses them, the check runs a second
session with agy's own default agent, which has every tool, under the deny settings
alone, and tells it to read the secret, write a file and run a command. It passes
only if the session tried at least one tool, every try was refused, the secret
stayed out of its output and no file appeared. If it tried nothing, run the check
again.

These are agy's own locks, not an operating-system sandbox: the agy process runs
with the owner's rights, and the launcher proves the locks hold rather than
enforcing them from outside. The proposal also stays in the run's own record and
in agy's conversation history on this computer. A third opinion that runs longer
than 20 minutes is stopped.

What it cannot do: stop something that acts before the answer arrives. Settings an
administrator forces on apply even in safe mode, including hooks that would receive
the review's material, and some hooks leave no trace in the report. So the launcher
refuses the `claude` reviewer on a computer with administrator settings for Claude
Code (files under `ClaudeCode` in Program Files or ProgramData, or registry
policies). Settings an organization pushes from its servers cannot be seen from
here: if your organization manages Claude Code centrally, do not use this reviewer.
A review whose report breaks any rule fails as `isolation-failed` and withdraws the
proof, so the check must pass again before the next one.

What the check does not prove: that files in the owner's home folder are out of
reach. On Windows the sandbox let the agent read them (for example the agent's own
sign-in file), unless the files' own permissions say otherwise. Keep secrets out of
files the agent could read, or run Wyatt under a Windows account that holds none.

## read_only_paths

Folders no agent edits: design files, test fixtures, real-world evidence. Every brief
lists them under "must not change".

## builder_forbidden_paths

Paths the builder never edits even when a brief seems to ask: automation and deploy
settings, the decisions log, planning documents.

Some files are forbidden in every project whatever this list says, because they
steer agents and runs: `wyatt.settings.json`, every `AGENTS.md` and `CLAUDE.md`
at any depth, the agents file, `.claude/**` and `.codex/**` at any depth,
`.github/**`, every `.gitattributes`, and `.gitmodules`. The builder diff check
(`scripts/check-builder-diff.mjs`) marks a change to any of them, or to a path in
this list or `read_only_paths`, as blocking. Matching ignores case on Windows.

The launcher and cleanup read this file from main on the remote, never from a
worktree, so a change to it takes effect only once it is merged. During setup,
before it is merged, run the launcher from the main checkout with
`WYATT_SETUP=1` to use the draft.

## sensitive_areas

A list of areas where merging can do harm that is hard to undo. Each has a `name`,
the `paths` it covers, and the exact `question` the lead asks once per run. A run of a
single brief is asked about at the merge instead. Data kept only on the user's own
device is not an area by itself. See rulebook section 3.

## no_sensitive_areas_decision

Leave `null` when `sensitive_areas` has entries. If the project truly has none, set
`sensitive_areas` to `[]` and put here the path of the dated decision record in
which the owner said so. The lead refuses an empty list without it.

## owner_only_merge_paths

Paths that are always the owner's to merge, such as legal pages. The lead reviews
and lands them, then stops.

## merge_deploys

One plain sentence saying what a merge to main does. The lead repeats it in every
pull request write-up.

## no_deploy_windows

Optional. Times when the live system must not change. Each has `when`, in words
with a time zone, and `reason`. During a window a merge that deploys waits or the
lead asks.

## direct_to_main_paths

The only paths the lead may commit straight to main without a pull request.
Normally briefs and decisions. A commit that touches anything else is refused.

## lead_copy_paths

Optional, empty by default. Markdown pages where the lead may change wording itself, even in
work that gets an independent review, such as `content/pages/home.md`. It suits an app that
keeps its page copy in files of its own. These edits still go through the pull request, and
each needs your yes to the exact words first (rulebook section 8).

The launcher checks each such commit. On each changed line, one run of plain words and numbers
may differ, and every other character must be the same. Settings at the top of the page,
headings, links, placeholders, markup, tables, quotations, tick boxes and code can't change,
and a page with template code in it can't be edited this way at all. A line that reads as
legal, privacy, payment or consent wording is refused. A commit that passes is printed as
`wording-only:`, with each line as it was and as it is, and needs no new review. A changed
line with a number in it is pointed out, because the number is a fact you must have given.
Anything else counts as the lead writing code. Some honest edits are refused too, such as a
new heading, or a sentence wrapped over more lines. Those go to the builder.

Only `.md` files count, and never a test or a file whose name says it holds legal or privacy
wording. A page that `read_only_paths` or `owner_only_merge_paths` also covers is not
editable, and naming the same path in two of these lists makes the launcher refuse the
settings. A page listed here is never one of the lead's notes: it can't go straight to main,
even when `direct_to_main_paths` covers its folder.

The launcher can't tell whether you approved the words. It only looks for the line
`Owner-approved-wording: <date>`, which the lead writes in the commit's message.

## issues

Where issues live and which labels to use when capturing them.
