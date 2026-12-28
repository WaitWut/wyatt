# YYYY-MM-DD: Short name of the decision

Save as `docs/decisions/YYYY-MM-DD-short-name.md`, one file per decision. Never
append to another decision's file. A later decision that changes this one gets its
own file and says which one it replaces.

**Decided by:** the owner / the lead, within what the owner delegated.
**Replaces:** nothing / `docs/decisions/YYYY-MM-DD-earlier.md`

## The question

What had to be decided, in one or two sentences.

## The decision

What was decided, stated so an agent can follow it without asking.

## Why

The reason, including anything that went wrong or could have.

## What it affects

Briefs, files or issues that depend on this, and anything that now has to change.

## Second opinion and red team

For big proposals only: a summary of what the second opinion and the red team each
said, what changed because of them, and what the lead disagreed with and why. If
either was skipped on the owner's word, say so here.

## Files left out of an independent review

Only when the owner agreed that a review may go ahead without files the reviewer cannot
read as text. Say what each file is, that the owner agreed, and when. Then paste the
lines the launcher printed, unchanged, each on a line of its own and not in a code
block. Delete this section otherwise. To take an approval back, name this file under
"Replaces" in a new record.

## Commits nobody can account for

Only when the owner agreed that a review may go ahead although nobody can say who wrote
some commits. Say what each commit changed, that the owner agreed, and when. Then paste the
lines the launcher printed, unchanged, each on a line of its own and not in a code block.
Delete this section otherwise. It is taken back the same way.
