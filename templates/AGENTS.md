# AGENTS.md

Rules for every AI agent working in this repository: the lead and the builder
alike. This file is binding. If `CLAUDE.md` or any other file disagrees with it,
this file wins and the other file has a defect.

This project runs on Wyatt. The workflow is in the Wyatt rulebook; this file holds
only what is specific to this product. Project settings are in
`wyatt.settings.json`.

## What this product is

Two or three sentences: what it does, who uses it, and what "working" means for
them.

## Hard rules

Rules about the product that no agent may break or reinterpret. Keep each one
short, and give the date and reason where it helps.

- Example: never store a card number. Payments go through the payment provider's
  hosted page only.
- Example: no real customer data in code, tests or fixtures. Use invented data.
- Example: the order confirmation email must name the store's return policy.

## Open questions: do not settle these yourself

If a task depends on any of these, stop and ask the owner.

1. Example: whether one account may own more than one shop.
2. Example: which browsers and phones must be supported.

## Not being built yet

Moving anything from this list into scope needs a recorded decision.

- Example: gift cards.

## Stop rule

If a task needs a product, usability, permission, data or architecture decision
that this file, the decisions folder and the brief do not settle, stop and say so.
Do not choose. Silence is a signal to stop, not permission to decide.

## For the builder

- Work only in the worktree the lead prepared.
- Never commit, push, branch, install, stash or reset. Never change automation or
  deploy settings.
- Never edit read-only paths or the paths the settings file forbids.
- No network access. If a step seems to need it, stop and say so.
- End every report with one verdict line, `WYATT-VERDICT: PASSED`, `FAILED` or
  `STOPPED`, and paste every failing check above it.

## Engineering basics

- Tests must be able to fail. Each test's name says what breaking it looks like.
- No placeholder that looks like real data. An empty state is honest.
- Line endings are set in `.gitattributes`. Stop if every line of a file shows as
  changed.
- Text files are UTF-8 without a byte order mark, and end with a newline. In
  PowerShell, `Set-Content -Encoding utf8` adds a byte order mark on some versions,
  and older versions refuse `utf8NoBOM`. `[System.IO.File]::WriteAllText(path,
  text)` writes UTF-8 without a byte order mark in every version.
