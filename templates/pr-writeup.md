# Pull request write-up

**Title:** `Brief NNN: plain title` (no full stop at the end)

The write-up is the whole review. If a merge is blocked, the first line says
"Not merged" and why.

---

Not merged: <reason>.   <!-- only when blocked; delete otherwise -->

## What this does

Two or three sentences in plain language. Then the files:

- `src/example/file.ts`: what changed and which brief section it serves.
- `tests/example-new-thing.test.ts`: what it proves, and what breaking it looks like.

## Findings

- **Blocking:** `file:line`, what is wrong, why it matters. <!-- or "None" -->
- **Note:** `file:line`, what was noticed. Fixed by the lead / left as is, and why.

## Checked

- The builder's report matched the worktree (builder diff check against the start
  commit: nothing blocking).
- Read the whole diff against the brief.
- Read what uses the changed code: `<places checked>`.
- Proved the key tests can fail: broke `<what>`, saw `<test>` fail, restored it.
- `<verify command>`: PASSED (builder) / PASSED (lead) / not run, and why.
- Looked at the result where a person sees it: `<page, printout, email>`.

## Not checked

Anything that could not be checked, and why. Anything only the owner can check.
Write "Nothing" only if that is true.

## Changes the lead made itself

None. <!-- or, for each: the commit, the exact change, "wording only" or "small fix", and when the owner said yes to it -->

## Owner sign-off

Owner sign-off (changes people see or use): pending: asked on YYYY-MM-DD / given
on YYYY-MM-DD for commit `<full sha>`, after seeing `<screenshot, preview link or
output>` / not needed: nothing people see or use changes, because `<why>`.
Pending means the pull request does not merge.

## What merging does

<the `merge_deploys` sentence from settings>. Sensitive area touched: none / `<name>`
(owner's yes for this run: given on YYYY-MM-DD / not given). Independent review of the
diff: pending / round `<1 or 2>`, `<verdict and what changed>`, for
`<start sha>..<reviewed sha>`, notes in issue NN / partial: the reviewer was not shown
`<each file>`, as the owner agreed in `<decision record>`, and the owner's yes to merging it
that way was given on YYYY-MM-DD / two reviews, by `<company>` and `<company>`, because
`<each commit that is not only the builder's, and why>`, accepted by the owner in
`<decision record, or "not needed: every author is known">`, blocking findings the owner
decided: `<each, or none>`, and the owner's yes to this merge was given on YYYY-MM-DD / not needed: no sensitive area and not
on the light path.

## Still missing after this merges

What the larger piece of work still needs, or "Nothing".

## Rules bent

None. <!-- or: which rule, why, and on whose authority -->

---

For issue NN. <!-- never "Closes" or "Fixes" -->
