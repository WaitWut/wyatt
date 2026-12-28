# Wyatt

**What You Asked, Tested Twice.**

Wyatt is the power user, so you don't have to be.

Wyatt runs your AI builds on your own computer. Claude plans and reviews. OpenAI's
Codex builds. An independent AI attacks the big plans before anything is built, and
each job goes to the cheapest model that can do it. You decide what your users see
and do.

Wyatt is not a new AI. It is a plugin for Claude Code: a role, a rulebook where
every rule comes with the thing that went wrong, a settings file for your app,
templates and a few scripts.

## Why Wyatt

- **Two companies check each other.** Claude plans and reviews. OpenAI's Codex
  builds. Neither one grades its own homework.
- **Big plans get attacked first.** Before a big change is built, an independent
  reviewer from a different company than the lead tries to break the plan. If it is
  too big or tangled, Wyatt says it needs more thought before anyone writes code.
- **The cheapest model that can do the job.** Routine work goes to a cheaper model,
  and the expensive one is saved for work that needs it. Wyatt recommends a model
  for each kind of job during setup, and you can just say yes. Power users can
  change which model does each kind of job.
- **You make the calls that matter.** How your app looks, feels and behaves stays
  yours. When nothing written down settles a question, Wyatt stops and asks instead
  of guessing.

## Who it's for

People building an app with AI who want it done carefully, without becoming experts
in AI models, git or code review. Wyatt makes those calls and asks you only about
what your users will see and do. You don't need to write code.

## How a change happens

It starts with you and ends with you.

1. **You** say what you want, in plain words.
2. **Wyatt** plans it: a short brief for each task, saying what to change, how to
   check it, what not to touch and which model to use.
3. **An independent reviewer** attacks the plan. Big plans only.
4. **Codex** builds it in a separate copy of your code and runs the tests. It never
   saves, uploads or merges anything itself.
5. **Wyatt** checks it: reads every changed line, breaks the code on purpose to make
   sure the tests notice, and looks at anything a person will see.
6. **Wyatt** fixes small problems itself and sends anything bigger back to Codex
   with a short, exact list.
7. **You** try it and say yes.

Changes your users will see or use wait for you to try them and approve. Work
behind the scenes ships on its own once every check passes. Sensitive areas, such
as a live database or anything that emails customers, get one question from Wyatt per
run and an independent review of the finished code.

The amount of review fits the work. A small first version, with no accounts, payments
or other people's data, skips the plan reviews and has its finished code checked once.
Reviews stop when nothing serious is left: small findings go on a list, and Wyatt asks
you before a third round.

Codex is the only builder so far. Support for other coding agents is in progress.

## Models and cost

Wyatt sorts every job into one of four tiers:

- **mechanical**: simple, repetitive work, such as adding new files from a clear
  pattern.
- **default**: most work.
- **reasoning**: work that needs real thinking.
- **escalation**: used only after the reasoning tier has failed, with a reason.

Each brief uses the cheapest tier likely to get the work right the first time. You
pick which model fills each tier once, during setup, in `wyatt.settings.json`, and
Wyatt recommends a model for each. Nothing else in the kit names a model, so
changing one is a one-line edit.

## Using Wyatt with Claude Projects

Wyatt works inside Claude Projects (beta). Run a thread on your own computer and
Wyatt works there the same as anywhere else. The project keeps track of the
threads, and Wyatt runs the build in each one.

1. In the Claude desktop app, turn on Remote Control for your project's folder, or
   run `claude remote-control` in that folder and leave it running.
2. Start the thread with **Work locally**, so it runs on your computer instead of
   in the cloud.
3. That thread uses your own Claude Code setup (settings, hooks, tools and the
   launcher that starts Codex), so Wyatt runs as it does anywhere else.

Two things to know:

- A local thread starts with the project's instructions, but not its memory.
- Cloud threads can't run Wyatt yet. They don't get your local setup, and Wyatt
  is Windows-only for now.

See the [Claude Projects docs](https://code.claude.com/docs/en/claude-projects).
Projects is in beta, so details may change.

## What you need

- Windows 10 or 11. Mac and Linux are described in
  [docs/platforms.md](docs/platforms.md) but untested.
- [Claude Code](https://code.claude.com), in the Claude desktop app or the terminal,
  signed in on a paid Claude plan. The free plan does not include Claude Code.
- The [Codex](https://github.com/openai/codex) command line tool, signed in with
  your OpenAI or ChatGPT account.
- Git for Windows, Node.js 20 or newer, and PowerShell 7.6.
- The GitHub command line tool (`gh`), signed in.
- Your app's code in a repository (repo) on GitHub, the folder GitHub keeps your code
  and its history in. For a brand-new app, start in an empty folder: Wyatt offers to
  create the repo, and adds the first automated check.

Only Claude Code has to be there first. Wyatt checks for the rest when you start and
offers to install what's missing.

## How to start

**First, Claude Code.** You need Claude Code installed and signed in on a paid Claude
plan. If you don't have it, paste this in PowerShell, then open a new window and run
`claude` to sign in. [Anthropic's setup page](https://code.claude.com/docs/en/setup#install-claude-code)
has the details.

```powershell
irm https://claude.ai/install.ps1 | iex
```

**Then, one sentence.** In Claude Code, open your app's folder and say:

> Install Wyatt from https://github.com/WaitWut/wyatt

Claude installs the plugin, checks your tools, offers to install any that are
missing, and starts setting Wyatt up on your app. You say yes, sign in to GitHub and
Codex, say what your app is, and merge the setup. That is the one
time you merge something yourself. After that, just say what you want.

**The steps Claude follows:**

1. Check `git`, `node`, `pwsh`, `gh` and `codex` with `--version`. If Git is there, go
   to step 2. If not, ask the owner one question that covers installing every missing
   tool and turning on automatic updates for Wyatt. After a yes, install Git now and
   leave the rest for step 4:
   ```powershell
   winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements
   ```
   This session does not see Git yet, so start the next commands with:
   ```powershell
   $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
   ```
2. Run this in the shell. If `claude` is not found, use the program at the path in
   the `CLAUDE_CODE_EXECPATH` environment variable instead.
   ```
   claude plugin install wyatt --marketplace https://github.com/WaitWut/wyatt
   ```
3. Run `claude plugin list --json` and find `installPath` for `wyatt@wyatt`.
4. Read `skills/wyatt-start/install.md` in that folder and follow it. It covers the
   tools, the sign-ins and the setup, and asks the owner before changing anything.

**To install by hand instead,** type these in Claude Code, start a new session in your
app's folder and type **Start a Wyatt session**:

```
/plugin marketplace add WaitWut/wyatt
/plugin install wyatt@wyatt
```

The full guide is [docs/SETUP.md](docs/SETUP.md), for brand-new and existing apps.

## Where it comes from

The workflow carried more than two hundred changes from idea to shipped on
MatchOps before it became a kit. Then a fresh AI, given nothing but the kit and
"follow the README", set Wyatt up and ran work through the whole loop, twice: once
on a brand-new app and once on an existing one. Those two dry runs found 46 gaps in
the kit itself, and a later test of the install found 14 more. All 60 were fixed or
tracked.

## Next levels

- **More coding agents.** Today: Codex. Pick the builder you already pay for. In
  progress.
- **Mac and Linux.** Today: Windows 10 and 11. Written up, not yet tested end to end.
- **Claude Projects cloud threads.** Today: threads on your own computer. Cloud
  threads need Mac and Linux support and your local setup first.
- **A second check on Wyatt's own fixes.** Today: the builder's work gets the full
  review, but small fixes Wyatt makes itself in other work don't yet get an independent reader.

## Working on the kit

`npm test` runs the kit's self-check. `npm run check` runs it and then the
private-string scan, which fails if a name, path or detail from a private app has
crept into the kit.

The scan's list is private, so it is never committed. Keep it outside the repo and
set `WYATT_PRIVATE_STRINGS` to its path, or put it at
`checks/private-strings.local.txt`, which git ignores.
[checks/private-strings.example.txt](checks/private-strings.example.txt) shows the
format. Without a list the scan stops with an error and scans nothing, and the
self-check marks its scan tests as skipped, not passed.

## License

MIT. See [LICENSE](LICENSE).
