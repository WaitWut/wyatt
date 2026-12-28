# Installing Wyatt for someone

You are Claude. The owner asked you to install Wyatt, usually by saying "Install
Wyatt from" and a link. The plugin is already on this computer: this file is part of
it. Carry on in this same session, without waiting for a reload.

The Wyatt folder is the one two levels above this file. When a Wyatt file says
`${CLAUDE_PLUGIN_ROOT}`, use that folder's full path. If a command needs `claude`
and it is not on PATH (the desktop app alone does not put it there), use the program
at the path in the `CLAUDE_CODE_EXECPATH` environment variable.

## 1. Check the tools

Wyatt runs on Windows 10 or 11, on the owner's own computer. If this session is
anywhere else, such as a Mac, Linux or a cloud session, do not install anything, write
settings or start an agent. Offer the read-only look described in `SKILL.md`, next to
this file, under "On a computer that is not Windows", then stop.

Run each check. Change nothing yet.

| Tool | Check | Good answer | What it is for |
|---|---|---|---|
| Git | `git --version` | 2.40 or higher | keeps the history of the code |
| Node.js | `node --version` | v20 or higher | runs Wyatt's scripts |
| PowerShell 7 | `pwsh --version` | 7.x | runs the builder's commands |
| GitHub tool | `gh auth status` | signed in, with `workflow` in the token scopes | opens and merges changes on GitHub |
| Codex | `codex --version`, `codex login status` | a version, signed in | builds the code |
| Claude Code command | `claude --version` | a version | runs a separate reviewer for sensitive work |

If `pwsh` comes from a `WindowsApps` folder, it is the packaged version that the
Microsoft Store and PowerShell 7.7 install. Codex's sandbox cannot start that one and
uses the older PowerShell built into Windows instead. Wyatt still works, so do not
call PowerShell missing: offer 7.6 as recommended, and go on without it if the owner
says no.

If `claude --version` fails, look for `%USERPROFILE%\.local\bin\claude.exe` before
calling it missing. Anthropic's installer puts it there but can leave the folder off
PATH. If the file is there, do not install a second copy: offer to add that folder to
the owner's PATH instead.

If Node.js is missing, check whether Smart App Control is on. This part of Windows
blocks programs it cannot identify, and Node's installer uses one:

```powershell
(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy').VerifiedAndReputablePolicyState
```

`1` means it is on, so use the ZIP steps in step 3 for Node.js and say so in the
question below. Any other answer, or none, means use winget.

## 2. Ask once

Tell the owner in a few plain lines what is there and what is missing. Then ask one
question that covers all of these, naming each one:

- installing each missing tool, by name, which accepts that tool's license terms
- adding Claude Code's folder to PATH, if step 1 found it missing from there
- turning on automatic updates for Wyatt, which are off by default for plugins

Say that Windows may show its own permission window for some tools, and that they
will sign in to GitHub and Codex themselves. Wait for a clear yes. If they say yes to
only some of it, do only that. If nothing is missing, ask only about updates.

If the owner already said yes in this session to a question that named these things,
that yes counts. Do not ask again; ask only about anything it did not name.

## 3. Install what is missing

Install only what is missing or too old, one at a time, in this order:

```powershell
winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements
winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements
winget install --id Microsoft.PowerShell -e --source winget -v 7.6.11.0 --installer-type wix --accept-package-agreements --accept-source-agreements
winget install --id GitHub.cli -e --source winget --accept-package-agreements --accept-source-agreements
npm.cmd install -g @openai/codex
npm.cmd install -g @anthropic-ai/claude-code
```

- **If Claude Code is only missing from PATH,** skip its npm line and run:
  ```powershell
  [Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";$env:USERPROFILE\.local\bin", "User")
  ```
- **Keep the `.cmd`.** A new Windows PC blocks script files, so plain `npm` and
  `codex` can fail in the PowerShell built into Windows with "running scripts is
  disabled". Use `npm.cmd` and `codex.cmd` there, also in commands you give the owner.
  Never change the PC's script policy for this.
- **Keep the version on the PowerShell line.** Version 7.7 and later install the
  packaged kind Codex's sandbox cannot start. If 7.6.11.0 is gone, use the newest 7.6 that
  `winget show` offers with `--installer-type wix`.
- **This session does not see new tools by itself.** Start each PowerShell command
  after an install with:
  ```powershell
  $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
  ```
- **If Smart App Control is on, or Node's installer fails with 1603 or 1723,** do not
  run the installer again: it will fail the same way. Never suggest turning Smart App
  Control off. Use the official ZIP from nodejs.org, which is the same Node.js without
  the installer. If the owner has not yet agreed to the ZIP, ask first:
  ```powershell
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  $dir = "$env:USERPROFILE\nodejs"
  if (Test-Path $dir) { throw "$dir already exists. Look at what is in it first." }
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  $v = ((Invoke-RestMethod 'https://nodejs.org/dist/index.json') | Where-Object { $_.lts } | Select-Object -First 1).version
  $name = "node-$v-win-$arch"; $zip = "$env:TEMP\$name.zip"
  Invoke-WebRequest "https://nodejs.org/dist/$v/$name.zip" -OutFile $zip -UseBasicParsing
  $line = (Invoke-RestMethod "https://nodejs.org/dist/$v/SHASUMS256.txt") -split "`n" | Where-Object { $_.Trim().EndsWith(" $name.zip") }
  $sha = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($zip))) -replace '-'
  if (-not $line -or $sha -ne ($line -split '\s+')[0]) { throw "Checksum does not match. Do not use this download." }
  & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $env:USERPROFILE
  if ($LASTEXITCODE -ne 0) { throw "Unpacking failed." }
  Rename-Item "$env:USERPROFILE\$name" nodejs
  [Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";$dir", "User")
  ```
  Tell the owner winget will not update this copy, and that replacing the folder with a
  newer Node.js also removes Codex, which then needs installing again. npm puts Codex in that same
  `nodejs` folder instead of `%APPDATA%/npm`, so use the path
  `(Get-Command codex.cmd).Source` prints when you write the machine file.
- **If the Store version of PowerShell is also there,** it can still come first.
  Set `shell_dir` for codex to `C:\Program Files\PowerShell\7` when you write the
  machine file during setup.
- **If winget is missing or an install fails,** give the owner that tool's download
  page and wait: git-scm.com, nodejs.org, cli.github.com, or the PowerShell 7.6
  `.msi` at github.com/PowerShell/PowerShell/releases. Never look for another source.

Run every check from step 1 again. An installer that said it worked is not proof.

## 4. Sign in

Only the owner signs in. Never ask for a password, a key or a token.

- **GitHub:** run
  `gh auth login --hostname github.com --git-protocol https --scopes workflow --web` in
  the background. It prints a one-time code and a web address. Give the owner both.
  When they have finished, run `gh auth setup-git`. The `workflow` permission lets setup
  add the automated check; without it GitHub refuses the push and the owner has to sign
  in twice. If they were already signed in without it, run
  `gh auth refresh --hostname github.com --scopes workflow` the same way.
- **Codex:** run `codex login` in the background. It opens the browser for them.

If either cannot run in the background, ask the owner to run it in a PowerShell
window. Check with `gh auth status` and `codex login status`.

## 5. Turn on updates

Only if they said yes. In the user settings file, `settings.json` in
`%USERPROFILE%\.claude` (or in the folder `CLAUDE_CONFIG_DIR` names), add
`"autoUpdate": true` to the existing `wyatt` entry under `extraKnownMarketplaces`,
beside `source`. Change nothing else in the file. If that entry is not there, tell
the owner to turn updates on in `/plugin`, under Marketplaces.

## 6. Go straight into setup

Read `SKILL.md`, next to this file, and follow it now.

- **This folder is their app's code, or an empty git repository:** an empty
  repository is a brand-new app. Go to "Setting up an app". Asking you to install
  Wyatt is the yes to begin. The tool check is already done.
- **This is an empty folder with no git repository:** ask whether it is for a
  brand-new app. If so, offer to create a private GitHub repository named after the
  folder. After a yes, run `git init -b main`, then
  `gh repo create <name> --private --source . --remote origin`, and go to "Setting up an
  app". A new app needs no code and no automated check first: setup adds the check.
- **You cannot tell:** ask whether this folder is the app.
- **It is not:** do not set Wyatt up here. Tell the owner Wyatt is installed. The last
  step is to open their app's folder in a new Claude Code session and type **Start a
  Wyatt session**. If they have no app yet, offer to help
  create an empty GitHub repository first.

In any later session Wyatt loads by itself.
