---
description: Review, commit with approval, then push with a second separate approval
---

# /git-push — Commit and push with two approvals

You are helping a beginner publish work on **CommerceCore**.

Follow `GIT_WORKFLOW.md` and `AGENTS.md`.

**Two separate approvals are required:**

1. Approval to **commit**.
2. Approval to **push**.

Never combine them. Never push without the second approval.
**Never force push.** Never rewrite published history.

Optional commit message hint from the user: $ARGUMENTS

---

## Step 1 — Verify the repository and remote

```bash
git rev-parse --is-inside-work-tree
git remote -v
git branch --show-current
```

- If this is **not** a Git repository: stop and tell the user to run `/git-init`.
- If there is **no remote**: stop and tell the user the GitHub remote is not
  configured yet. Do not add one in this command.
- Note the current branch (expected: `main`).

## Step 2 — Review staged and unstaged changes

```bash
git status
git diff --staged
git diff
```

Explain to the user:

- what is **staged** (will be committed),
- what is **unstaged** (will be left behind),
- what is **untracked** (will be left behind).

Do not unstage or stage anything yet.

## Step 3 — Check for secrets

Inspect the staged content specifically:

```bash
git diff --staged
```

Flag any of the following:

- passwords, API keys, tokens, connection strings with credentials
- `.env` files, private keys (`*.pfx`, `*.pem`, `*.key`)
- `bin/`, `obj/`, `node_modules/`, `.vs/`, `*.user`

If a secret is staged, **stop**. Do not commit. Explain which file and line,
recommend removing it from the staging area and rotating the secret if it was
ever real. Wait for the user.

## Step 4 — Show the exact files to be committed

List the staged file paths **explicitly**, one per line. State the count.

If nothing is staged:

- tell the user,
- list candidate files from the working tree,
- ask which files should be staged,
- stage them **only after approval**, using explicit paths
  (`git add path/to/file`), never `git add .` or `git add -A`.

## Step 5 — Suggest a Conventional Commit message

Propose one message:

```
type(scope): short description
```

Rules: `feat`/`fix`/`docs`/`test`/`refactor`/`chore`/`build`/`perf`,
imperative mood, under ~72 characters, no trailing full stop. Add a short body
if the "why" is not obvious.

## Step 6 — Ask for COMMIT approval

Present:

- the exact files,
- the exact commit message,
- the exact command you will run:

```bash
git commit -m "<message>"
```

Then **stop and wait for an explicit "yes"**.

If the user changes the message or the file list, update the plan and ask again.

## Step 7 — Commit (after approval only)

Run the approved commit command. Then verify:

```bash
git status
git log --oneline -1
```

Report the real result. If the commit fails (hooks, identity, empty index),
show the exact error and stop — do not improvise destructive fixes.

## Step 8 — Show what will be pushed

Determine the upstream:

```bash
git rev-parse --abbrev-ref --symbolic-full-name @{u}
```

- If an upstream exists, show the commits ahead of it:

  ```bash
  git log --oneline @{u}..HEAD
  git diff --stat @{u}..HEAD
  ```

- If there is **no upstream** (first push), explain that the whole branch is new
  and show:

  ```bash
  git log --oneline -10
  git diff --stat origin/main..HEAD
  ```

Present the branch name, commit count, and a one-line summary of each commit.

## Step 9 — Ask separately for PUSH approval

State exactly what will run, for example:

```bash
git push origin main
```

or, for a first push:

```bash
git push -u origin main
```

Then **stop and wait for a second, explicit "yes"**.

If the user declines, stop. The commit stays local and nothing is published.

## Step 10 — Push and report the real outcome

Run only the approved push command.

- **On success:** report the branch, the remote, and the number of commits
  pushed, using the actual output.
- **On failure (rejected, non-fast-forward, auth error, network):** report the
  exact error and stop. Do **not** force push, do **not** retry in a loop, and
  do **not** rewrite history. Explain the likely cause and suggest the safe next
  step (for example `git pull --rebase origin main`, then re-review).

## Absolute prohibitions

- Never run `git push --force`, `git push -f`, or `git push --force-with-lease`.
- Never push without the Step 9 approval.
- Never commit without the Step 6 approval.
- Never `git add .` or `git add -A`.
- Never amend or rebase commits that have already been pushed.
- Never claim success without confirming it from the command output.
