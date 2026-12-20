# Issue templates

## Capture

Use this when the owner reports something. No research yet. One issue per thing.

**Title:** the symptom, in the owner's words. Example: "Checkout button does
nothing on a phone"

```
Reported by the owner, YYYY-MM-DD: "<their words>"

How to see it: <steps, page, account type>
What it blocks: <who or what is stuck>
```

Labels from the settings file (`bug`, `enhancement`, `design` or similar).

## Work-up

Use this as a comment when the issue is investigated, before it becomes a brief.

```
Read against main at <commit>.

What happens: <plain words>, at `file:line`.
Why: <plain words>.
What fixing it takes: <a one-line fix / a brief / a decision from the owner>.
Needs the owner: <the decision, with a recommendation> / nothing.
```

## Closing

Close by hand only after the change has merged and deployed, naming the pull
request. Never close an issue because it looks fixed.
