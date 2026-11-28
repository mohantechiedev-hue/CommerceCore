---
description: Review changes, check for secrets, build, test, and suggest a commit message
---

# /git-update — Review the working tree safely

You are helping a beginner review the current state of the **CommerceCore**
repository before committing.

Follow `GIT_WORKFLOW.md` and `AGENTS.md`.

**This command never commits, never pushes, and never stages files.**
It only inspects, builds, tests, and reports. At the end you **stop and wait**
for the user's decision.

Optional user note about this update: $ARGUMENTS

---

## Step 1 — Confirm this is a Git repository

```bash
git rev-parse --is-inside-work-tree
```

If this is **not** a repository, stop and tell the user to run `/git-init` first.

## Step 2 — Inspect the working tree

Run:

```bash
git status
git diff
git diff --staged
git log --oneline -5
```

Summarise for the user:

- **Modified files** — what changed and, in one sentence each, why it appears to
  have changed.
- **Untracked files** — what they are and whether they belong in the repo.
- **Staged files** — what is already staged (do not unstage anything).
- **Recent commits** — the last few, for context.

Use plain language. Do not dump raw diffs at the user; explain them.

## Step 3 — Check for secrets and unnecessary files

Review the changed and untracked files for:

- `.env` files, or appsettings containing real connection strings or passwords
- API keys, tokens, private keys (`*.pfx`, `*.pem`, `*.key`), certificates
- Build output: `bin/`, `obj/`
- `node_modules/`
- IDE files: `.vs/`, `.idea/`, `*.user`, `*.suo`
- Logs, local database files (`*.mdf`, `*.ldf`), large binaries

For each problem found:

1. Name the file.
2. Explain why it must not be committed.
3. Recommend the fix (usually: leave it untracked, or add it to `.gitignore`).

**Do not edit `.gitignore` or delete files** — recommend and wait for approval.

If you find a real secret, flag it prominently and stop before suggesting a
commit message.

## Step 4 — Build if a .NET solution exists

Check for a solution or project file:

```bash
git ls-files "*.sln" "*.slnx" "*.csproj"
```

- If a solution or project exists, run:

  ```bash
  dotnet build
  ```

- If nothing exists yet (documentation-only project), say so explicitly and skip
  the build. Do not pretend it passed.

Report the **actual** result, including warnings and errors.

## Step 5 — Test if test projects exist

Look for test projects (for example `*Tests.csproj`, or projects referencing
`Microsoft.NET.Test.Sdk`, xUnit, NUnit, or MSTest).

- If test projects exist, run:

  ```bash
  dotnet test
  ```

- If none exist, say so explicitly and skip. Do not claim tests passed.

Report real pass/fail counts.

## Step 6 — Prepare the update summary

Write a short summary the user can read in 30 seconds:

- **What changed** — grouped by area (docs, API, database, tests).
- **Why** — the purpose of the change.
- **Verification** — build result and test result (or why they were skipped).
- **Risks** — anything unfinished, anything that should not be committed.

## Step 7 — Suggest a Conventional Commit message

Propose **one** message in this format:

```
type(scope): short description
```

Use `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `build`, or `perf`.
Keep the subject under ~72 characters, imperative mood, no trailing full stop.

If the change is large, also suggest an optional commit body explaining the
"why". If the change clearly contains unrelated work, suggest splitting it into
separate commits and list them.

## Step 8 — Stop and hand control back

End with:

- the suggested commit message,
- the list of files that *would* be staged,
- any warnings from Step 3,
- the build/test results.

Then state clearly:

> **Nothing has been staged, committed, or pushed.**
> Review the above, then run `/git-push` when you are ready to commit.

**Do not run `git add`, `git commit`, `git push`, or any other command that
changes repository state.**
