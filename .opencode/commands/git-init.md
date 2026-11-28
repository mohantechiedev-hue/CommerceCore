---
description: Safely initialise Git and configure the GitHub remote (approval required)
---

# /git-init — Initialise Git for CommerceCore

You are helping a beginner set up Git for the **CommerceCore** project.
Follow `GIT_WORKFLOW.md` and `AGENTS.md` at all times.

**This command is read-only until the user gives explicit approval.**
Do not run any command that changes repository state until then.
Never commit. Never push. Never overwrite existing Git configuration.

If the user passed a GitHub repository URL, it is: $ARGUMENTS

Work through the steps below **in order**. Stop immediately at the first
blocking problem and report it clearly instead of working around it.

---

## Step 1 — Check that Git is installed

```bash
git --version
```

- If this fails or Git is missing: **stop**. Tell the user Git is not installed
  and point them to <https://git-scm.com/downloads>. Do not continue.
- If it succeeds: note the version and continue.

## Step 2 — Verify the current project directory

```bash
pwd
```

Confirm this is the CommerceCore project root. It should contain
`AGENTS.md`, `PROJECT_PLAN.md`, `GIT_WORKFLOW.md`, `README.md`, and `.gitignore`.

- If any of these are missing, **stop** and ask the user to confirm the correct
  folder. Do not initialise Git in the wrong place.

## Step 3 — Check whether Git is already initialised

```bash
git rev-parse --is-inside-work-tree
git status
git remote -v
git branch --show-current
```

- If this **is already a Git repository**: **stop**. Do not run `git init` again.
  Report the existing branch, remotes, and working-tree state, then ask the user
  what they want to do next.
- If it is **not** a repository: continue.

## Step 4 — Review .gitignore

Read `.gitignore` and confirm it covers:

- .NET build output (`bin/`, `obj/`)
- `node_modules/`
- Environment files and secrets (`.env`, local appsettings, keys, certificates)
- IDE-generated files (`.vs/`, `.idea/`, `.vscode/`, `*.user`, `*.suo`)

Report anything important that is missing. **Do not edit `.gitignore`** in this
command — suggest the change and wait for approval.

## Step 5 — Inspect existing Git configuration (do not overwrite)

```bash
git config --global user.name
git config --global user.email
git config --local --list
```

- If a name or email is missing, ask the user what to use.
- If values already exist, **leave them alone**. Never overwrite global or
  local configuration.
- Note: `git config --local` will not exist before `git init`, which is expected.

## Step 6 — Ask for the GitHub repository URL (if not provided)

If Step 1's `$ARGUMENTS` is empty, ask the user for the **empty** GitHub
repository URL (for example `https://github.com/username/CommerceCore.git`).

Confirm the repository is empty (no README, no `.gitignore`, no licence).

## Step 7 — Present the plan and ask for approval

Before changing anything, show the user exactly what you intend to run:

```bash
git init
git branch -M main
git remote add origin <REPOSITORY_URL>
```

Also show:

- the identity that will be used (name and email),
- the branch name (`main`),
- the remote URL.

Then **stop and wait for an explicit "yes"**. If the user says no, stop and
change nothing.

## Step 8 — Configure only after approval

After approval, run the commands from Step 7 one at a time.
If any command fails, stop and report the real error — do not retry blindly
and do not try alternative destructive fixes.

Then verify:

```bash
git status
git branch --show-current
git remote -v
```

## Step 9 — Report and stop

Summarise:

- whether Git was already initialised or newly created,
- the branch name,
- the configured remote,
- the identity in use,
- any `.gitignore` gaps you noticed,
- anything that failed, with the exact message.

Then remind the user:

- **Nothing has been committed.**
- **Nothing has been pushed.**
- The next step is `/git-update` to review files, then `/git-push` for an
  approved first commit and push.

**Never commit or push in this command.**
