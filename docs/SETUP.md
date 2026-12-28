# Setting Wyatt up

About 30 minutes if the tools are already installed. Allow longer for a brand-new
app that still needs its first automated check.

There are two paths: a brand-new app, and an app whose code already exists. Both
start with the same steps.

## Quick path

You need Claude Code first, installed and signed in on a paid Claude plan (the free
plan does not include it). To install it, see step 6 of
[Install the tools](#1-install-the-tools).

Then open your app's folder in Claude Code and say: **Install Wyatt from
https://github.com/WaitWut/wyatt**. Claude does steps 1 to 3 below with you and goes
straight into setup.

By hand, the same thing is:

1. Install and check the tools, then install the Wyatt plugin (steps 1 to 3 below).
2. Open your app's code in Claude Code and type: **Start a Wyatt session.**
3. Say yes to the setup: Wyatt shows the files it wants to add; read the summary
   and merge it. This is the one time you merge something yourself.

The rest of this page is the detail behind those three steps.

## Every app

### 1. Install the tools

On the Windows computer where the work will happen, install:

1. **Git for Windows** from git-scm.com. Keep the default options.
2. **Node.js** 20 or newer from nodejs.org.
3. **PowerShell 7.6**. Codex's sandbox cannot start version 7.7 or the Microsoft Store
   version. It uses the older PowerShell built into Windows instead, which works, but
   7.6 is better. Install it with this command:
   ```powershell
   winget install --id Microsoft.PowerShell -e --source winget -v 7.6.11.0 --installer-type wix
   ```
   Or download the 7.6 `.msi` from the PowerShell releases page on GitHub.
4. **The GitHub command line tool** from cli.github.com. Then, in PowerShell:
   ```powershell
   gh auth login --scopes workflow
   gh auth setup-git
   ```
   The second command lets Claude Code read a private Wyatt repository using the
   same sign-in.
5. **Codex.** In PowerShell:
   ```powershell
   npm.cmd install -g @openai/codex
   codex.cmd login
   ```
   The `.cmd` matters on a new PC: Windows blocks script files by default, so plain
   `npm` and `codex` can fail with "running scripts is disabled".
6. **Claude Code**, signed in on a paid Claude plan: either the Claude desktop app, or
   the terminal version, with this command in PowerShell:
   ```powershell
   irm https://claude.ai/install.ps1 | iex
   ```
   If a new window says `claude` is not recognized, see "claude is not recognized"
   below.

### 2. Check your tools

Open a new PowerShell window, so it sees everything you just installed, and run
each command. A good answer looks like the one on the right.

| Command | A good answer |
|---|---|
| `git --version` | `git version 2.40` or higher |
| `node --version` | `v20` or higher, such as `v22.11.0` |
| `pwsh --version` | `PowerShell 7.` and a number |
| `gh auth status` | `Logged in to github.com` with your account, and `workflow` in the token scopes |
| `codex --version` | A version number, not "not recognized" |
| `claude --version` | A version number. Needed for the Claude reviewer of sensitive work, even if you use the desktop app. |

"Not recognized" means the tool is missing or the window was opened before you
installed it. Wyatt runs the same checks when you start a session and tells you
what's missing.

### 3. Install the Wyatt plugin

In Claude Code, type:

```
/plugin marketplace add WaitWut/wyatt
/plugin install wyatt@wyatt
```

This installs Wyatt for every app on this computer. Then turn on automatic updates
for the `wyatt` marketplace in `/plugin`, under Marketplaces. Without it you update
by hand with `/plugin marketplace update wyatt`.

**For one app only.** In a terminal, inside your app's folder, run these instead.
`local` keeps the install to you on this app; `project` shares it with everyone who
opens the same code.

```powershell
claude plugin marketplace add WaitWut/wyatt --scope local
claude plugin install wyatt@wyatt --scope local
```

**From a copy on your computer.** If you have the Wyatt folder itself, for example
to try a version that is not on GitHub, give its full path in place of
`WaitWut/wyatt` in the first command. For one app only, from a copy:

```powershell
claude plugin marketplace add 'C:\path\to\wyatt' --scope local
claude plugin install wyatt@wyatt --scope local
```

There is one `wyatt` marketplace per computer, whatever the scope. Adding it again
from another place, such as a folder after GitHub, points it at the new place for
every app that installed Wyatt from it, and the command says so. To go back, add
the previous source again. `claude plugin list` shows the folder each install reads
from. It can show one entry per app and version, and does not say which app each
belongs to.

After installing, start a new Claude Code session in your app's folder so the Wyatt
skills load.

Setup later writes `.claude/settings.json` in your app's code, which offers the
plugin from GitHub to anyone else who opens it.

### 4. Open your app's code

Open your app's folder in Claude Code. In the desktop app, choose the folder when
starting a session. In the terminal, `cd` into the folder and run `claude`.

## A brand-new app

1. Make an empty folder and open it in Claude Code. With the one-sentence install,
   Wyatt offers to create the repository (repo) for you. By hand, create an empty repo
   on GitHub and clone it. A repo is the folder GitHub keeps your code and its history
   in.
2. In Claude Code, type: **Start a Wyatt session.**
3. Wyatt sees there is no `wyatt.settings.json` and offers to set your app up. Say
   yes.
4. Wyatt checks your tools and tells you what is missing.
5. Tell it what your app is, in a sentence or two. Wyatt then shows one short list of
   what it will use, including any risky areas and which companies see your code. Say
   yes, or say what to change.
6. Wyatt runs a short safety check of each AI on your computer: a few short
   sessions on the cheapest model, which must pass before any AI touches your code.
7. Say yes to the setup: Wyatt shows the files it wants to add; read the summary
   and merge it. This is the one time you merge something yourself.

A brand-new app has no automated check yet, and the merge gate cannot pass
without one. Wyatt adds a small one to the setup and shows you what it runs.

If your main branch is protected so that nothing reaches it without a pull request,
briefs go through a pull request too. Wyatt handles that; expect one small extra
pull request per brief.

## An app that already exists

1. Make sure your main branch is clean and up to date.
2. In Claude Code, type: **Start a Wyatt session.**
3. Wyatt sees there is no `wyatt.settings.json` and offers setup. Say yes.
4. Wyatt checks your tools and tells you what is missing.
5. It reads your code to fill in test commands and automated checks. It never
   changes a file you already have without showing you the change first. Where you
   already have an `AGENTS.md` or `CLAUDE.md`, it shows you the exact lines it
   would add, keeps what you wrote, and asks about anything that conflicts.
   If the app already has its own rules for how AI agents plan, build, review or merge
   work, Wyatt shows you one list of what would go, what replaces it and what stays.
   Nothing on it is removed until you say yes. Rules kept outside the repository, such
   as your personal skills, are yours to change; Wyatt tells you which ones.
6. Say yes to the same short list as for a brand-new app, or change it. Wyatt runs
   the same safety check.
7. Say yes to the setup: read the summary and merge it yourself.

If your app already keeps briefs in another folder, keep them there and point
`paths.briefs` at it. Do not move old briefs; their history matters.

## After setup

Start every session with "Start a Wyatt session." Then say what you want. Wyatt
asks before a run that touches a risky area, and tells you when something is
merged or when it needs you.

## If something goes wrong

- **"claude is not recognized" right after installing Claude Code.** Try a new
  PowerShell window first. If `%USERPROFILE%\.local\bin\claude.exe` exists, that
  folder is missing from your PATH. Add it with this command, then open a new window:
  ```powershell
  [Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";$env:USERPROFILE\.local\bin", "User")
  ```
- **Node.js fails to install with error 1603 or 1723, or Windows says "Part of this app
  has been blocked".** Smart App Control, a Windows security feature, is blocking a
  helper inside Node's installer. Leave Smart App Control on: Windows may not let you
  turn it back on. Tell Claude: "Install Node.js from the official ZIP, using the steps
  in Wyatt's install.md."
- **"No shell on the builder's machine."** You are in a cloud session. Codex runs on
  your computer, so open your app's code in the desktop app or the terminal instead.
  Before setup, a cloud session can still read your code and prepare the setup list.
- **You're in a Claude Projects cloud thread.** Cloud threads run on Linux without
  your local setup, so Wyatt cannot run there. Start the thread on your own computer
  instead. See [platforms](platforms.md#cloud-sessions-and-claude-projects).
- **"Codex not found."** Set `command` for codex in the machine file
  (`%LOCALAPPDATA%/wyatt/machine.json`; `node <wyatt>/scripts/invoke-agent.mjs home`
  prints where it is) to where npm installed it. On Windows that
  is usually `%APPDATA%/npm/codex.cmd`.
- **"has no current sandbox proof" or "last sandbox check ... failed."** Wyatt starts no agent until its sandbox has
  passed the check on your computer, and checks again after each Codex update. Ask
  Wyatt to run the sandbox check, or run
  `node <wyatt>/scripts/invoke-agent.mjs check --agent codex --model <cheapest model>`.
- **If Codex cannot start PowerShell.** The builder runs no commands, and its
  output has an error about creating the process, such as
  `CreateProcessAsUserW failed: 5 (Access is denied.)`. Install the ZIP version of
  PowerShell 7 to a folder of its own and set `shell_dir` for codex in the machine
  file to that folder.
- **"windows_sandbox", or every builder command "blocked by policy".** Builder runs
  do not read your own Codex settings file, so on Windows the sandbox choice comes
  from `windows_sandbox` in the machine file. Building needs `elevated`.
- **Errors about other tools at the start of a builder run.** Builder runs do not
  load your own Codex settings, so the tool servers (MCP servers) listed there
  should not start. If such an error appears, open the run's `record.json` in
  `%LOCALAPPDATA%/wyatt/runs/<run id>/` and check that its `argv` includes
  `--ignore-user-config`.
- **"used tools outside its sandbox", outcome `isolation-failed`.** Codex called an app
  connected to your OpenAI account, or the web, although the launcher turns both off.
  Look at `outside_calls` in the run's `record.json` and at the calls in its
  `events.jsonl` to see what was done. Do not use the run's work. Disconnect the app in
  your OpenAI account if you are unsure, then run the sandbox check again.
- **git inside the builder warns it cannot read the global ignore file.** The
  sandbox user cannot read your own git settings. The warning does not affect the
  run.
- **git inside the builder says the folder is owned by someone else.** Codex's
  sandbox runs as a different Windows user, so git's ownership check can refuse the
  worktree. The builder can run `git -c safe.directory=<worktree> status` instead.
  The lead checks the worktree itself afterwards either way.
- **The merge gate keeps stopping on a missing check.** The names in
  `checks.expected` must match the check names GitHub shows on a pull request
  exactly.
