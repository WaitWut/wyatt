# NNN: Plain title of the task

### Model tier

`default` (model id from settings: `<id>`)

### Effort

`medium`

### Why

One or two lines: why this tier and effort, and confirmation that the brief fits in
one run.

**Written:** YYYY-MM-DD, against main at `<commit>`. **For:** issue NN.
**Depends on:** brief NNN (merged) / nothing. **Blocked by:** nothing.

## Independent review

- **Sensitive area:** none / its name in the settings.
- **Files a reviewer can't read as text:** none / each path. PDFs, images, fonts,
  archives and anything else that is not plain text, whether this brief adds, changes or
  deletes it.

## Scope

What this brief does, in a few sentences. What it must not start.

## Sources of truth

- `AGENTS.md` (hard rules)
- `docs/decisions/YYYY-MM-DD-name.md`
- Any design file this brief follows, by path.

## Instructions

1. In `src/example/file.ts:42`, the function that ... Change it so that ...
2. Add `tests/example-new-thing.test.ts` with these cases: ...
   Each test's name says what breaking it looks like.

## Files

- **May change:** `src/example/file.ts`
- **May add:** `tests/example-new-thing.test.ts`
- **Must not change:** read-only paths from the settings file, plus anything else
  named here.

## Acceptance criteria

- [ ] A check a machine can run, with its expected result.
- [ ] Another one.
- [ ] `<verify command>` reports PASSED.

## Return format

Anything the report must include beyond the standard reply. Write "Nothing extra"
if there is nothing.

## When the brief is silent

Stop and report, without choosing, if:
- the work seems to need a decision nothing written settles;
- two requirements above cannot both hold;
- a cited line does not say what this brief claims.

<!--
Before dispatch, confirm the nine checks (rulebook section 5):
1 every input has a producer   2 every pair of "musts" can both hold
3 placeholders are empty        4 file:line for every fact, checked today
5 no repository-allocated numbers   6 nothing both required and forbidden
7 fits in one run   8 verify last, leave reviewable work   9 read-only paths listed
Then run the brief checker.
-->
