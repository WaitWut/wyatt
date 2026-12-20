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
  and the expensive one is saved for work that needs it. The defaults are set up for
  you. Power users can change which model does each kind of job.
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
as a live database or anything that emails customers, still get one question from
Wyatt per run.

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

Claude Projects (beta) is a coordinator Claude that hands tasks to separate
threads.

**What works:** a thread that runs on your own computer through Remote Control. It
uses your real Claude Code setup (plugins, skills, hooks, settings and the launcher
that starts Codex), so Wyatt runs there as it does anywhere else.

Two things to know:

- That kind of thread does not load the Project's memory, only its instructions.
- Running Wyatt inside a Project means two managers. Let the Project keep track of
  threads, and let Wyatt run the build.

**What doesn't work yet:** cloud threads. Wyatt version 1 is Windows-only, and cloud
threads run on Linux without your local hooks, settings, skills or launcher.

**Why not just use Claude Projects?** If you're happy with one company's models
making the calls, use Claude Projects. It's the polished default. Wyatt is for when
you want models from two companies checking each other, control over what each job
costs, and a deliberate point where a person signs off.

See the [Claude Projects docs](https://code.claude.com/docs/en/claude-projects).
Projects is in beta, so details may change.

## What you need

- Windows 10 or 11. Mac and Linux are described in
  [docs/platforms.md](docs/platforms.md) but untested.
- [Claude Code](https://code.claude.com), in the Claude desktop app or the terminal,
  on a Claude plan that includes it.
- The [Codex](https://github.com/openai/codex) command line tool, signed in with
  your OpenAI or ChatGPT account.
- Git for Windows, Node.js 20 or newer, and PowerShell 7.
- The GitHub command line tool (`gh`), signed in.
- Your app's code in a repository (repo) on GitHub, with at least one automated
  check that runs on pull requests. A repo is the folder GitHub keeps your code and
  its history in.

Wyatt checks these when you start and tells you what's missing.

## How to start

The full guide is [docs/SETUP.md](docs/SETUP.md), for brand-new and existing apps.
In short:

1. **Install Wyatt.** In Claude Code, type:
   ```
   /plugin marketplace add WaitWut/wyatt
   /plugin install wyatt@wyatt
   ```
2. **Start Wyatt.** Open your app's code in Claude Code and type: **Start a Wyatt
   session.** Wyatt checks your tools and asks a few questions about your app.
3. **Say yes to the setup.** Wyatt shows the files it wants to add. Read the summary
   and merge it. This is the one time you merge something yourself. After that, just
   say what you want.

## Where it comes from

The workflow carried more than two hundred changes from idea to shipped on
MatchOps before it became a kit. Then a fresh AI, given nothing but the kit and
"follow the README", set Wyatt up and ran work through the whole loop, twice: once
on a brand-new app and once on an existing one. Those two dry runs found 46 gaps in
the kit itself, which were fixed or tracked.

## Next levels

- **More coding agents.** Today: Codex. Pick the builder you already pay for. In
  progress.
- **Mac and Linux.** Today: Windows 10 and 11. Written up, not yet tested end to end.
- **Claude Projects cloud threads.** Today: threads on your own computer. Cloud
  threads need Mac and Linux support and your local setup first.
- **A second check on Wyatt's own fixes.** Today: the builder's work gets the full
  review, but small fixes Wyatt makes itself don't yet get an independent reader.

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
