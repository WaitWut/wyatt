# Platforms

## Windows: tested

Everything in Wyatt version 1 was built and run on Windows 10 and 11 with
PowerShell 7, Git for Windows, Node.js and the Codex command line tool.

Inside Codex's sandbox the builder's shell may not match yours. In one run it
refused `-Encoding utf8NoBOM` and read UTF-8 files as another encoding, as Windows
PowerShell 5.1 does, and `rg` was not available. The AGENTS.md template gives a
way to write files that works in every PowerShell version.

## Mac and Linux: untested

Nothing here has been run end to end. What should carry over, and what to watch:

- **Scripts.** The brief checker and the direct-to-main check are plain Node and
  should work as they are. The launcher is plain Node too. The cleanup script is
  PowerShell 7; install PowerShell 7 (`pwsh`) and it should run. The cleanup script
  uses the system's own path separator.
- **The launcher refuses to start Codex here for now.** Its sandbox self-check is
  written for Windows, and no agent takes a role on a computer where its sandbox has
  not been proved. The Claude reviewer has no sandbox to prove, so its no-tools
  check runs anywhere, but it is untested off Windows. The other scripts should work.
- **Commands in the skills** are written for PowerShell. They work in `pwsh` on Mac
  and Linux, but backslashes in paths should become forward slashes.
- **Codex's sandbox** behaves differently on each system. Check that a builder run
  can edit files in the worktree and cannot reach the network before relying on it.

## Cloud sessions and Claude Projects

Claude Code sessions in the cloud can read and review, but cannot start Codex,
because Codex runs on your own computer. Wyatt says so at the start of the session
and does not try to work around it. For an app that is not set up yet, it can read the
code and prepare what setup needs, without changing anything.

Claude Projects (beta) works the same way:

- **Cloud threads can't run Wyatt.** They run on Linux, without your local hooks,
  settings, skills or the launcher that starts Codex.
- **Threads on your own computer can.** A thread started through Remote Control
  uses your real Claude Code setup, so Wyatt runs there as usual. It loads the
  Project's instructions but not its memory.
