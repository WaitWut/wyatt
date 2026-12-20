---
name: wyatt-issues
description: Capture and work up issues on a Wyatt project. Use when the owner reports something wrong or wanted, dumps notes from a test run, asks to file or open an issue, or asks to investigate an issue before it becomes a brief.
---

# Wyatt: issues

Rulebook section 15 governs this: `${CLAUDE_PLUGIN_ROOT}/rulebook/RULEBOOK.md`.
The formats are in `${CLAUDE_PLUGIN_ROOT}/templates/issue.md`. Labels come from
`issues.labels` in `wyatt.settings.json`.

Issues hold what is wrong or wanted. Briefs hold work in progress. Decision records
hold reasons. Keep each in its place.

## Which mode

- The owner is reporting things, or pasting notes: **capture**.
- The owner asks why something happens, what fixing it takes, or to get an issue
  ready for a brief: **work-up**.
- When unsure, capture first. Work-up can follow.

## Capture

Fast, no research.

1. Split the owner's message into separate things. One issue per thing.
2. Before creating each one, search open issues for a duplicate. If one exists,
   add the new detail as a comment instead.
3. Title each issue by the symptom, in the owner's words.
4. Body: the owner's words with the date, how to see it, what it blocks.
5. Apply a label. If a label the settings name does not exist yet, create it.
6. Reply with one line per issue: number, title, link.

Do not investigate during capture. Do not guess at causes in the issue.

## Work-up

1. `git fetch`, and note the main commit. The comment's first line is
   `Read against main at <commit>.`
2. Find what happens, with `file:line` for every claim. Read the code; do not trust
   a document over the repository.
3. Say why in plain words.
4. Say what fixing it takes: a one-line fix, a brief, or a decision from the owner.
5. If it needs the owner, ask once, with a recommendation. Record the answer as a
   dated decision record before any brief is written.
6. Post the work-up as a comment. Do not rewrite the owner's original words.

When an issue becomes a brief, re-read every citation against main on the day the
brief is written.

## Closing

Close an issue by hand only after its change has merged and the deploy has
succeeded, naming the pull request. Never use closing keywords in pull requests or
commits. Never close an issue because it looks fixed.
