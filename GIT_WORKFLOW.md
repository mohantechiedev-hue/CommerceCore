# GIT_WORKFLOW.md — CommerceCore

How we use Git and GitHub on this project.

**Current status:** This checkout is on the `main` branch and tracks the
configured `origin` remote. GitHub updates still require explicit user approval;
this document does not authorize staging, committing or pushing.

---

## 1. Golden Rules

These are non-negotiable:

1. **Never push without the user's explicit approval.** Every push is a separate, confirmed decision.
2. **Never force push.** No `git push --force`, no `git push -f`, no `--force-with-lease`. If history is wrong, fix it with a new commit.
3. **Never `git add .` blindly.** Stage files explicitly by name, after checking what changed.
4. **Never commit secrets.** No `.env`, no connection strings with passwords, no keys.
5. **Never rewrite history** that has been pushed (no `rebase` or `amend` on shared commits).
6. **Never `git init`, add a remote, or connect GitHub** unless the user asks.

---

## 2. Repository Status

This checkout is already initialised. Do not run `git init` or replace the
branch setup as part of normal work.

Current state:

- Branch: `main`
- Remote: `origin`
- Upstream: `origin/main`

Verify the state before making changes:

```bash
git status --short --branch
git branch --show-current
git remote -v
```

Check your Git identity is configured (once per machine; never commit your
personal identity configuration):

```bash
git config user.name
git config user.email
```

If the identity is missing, set it locally or globally using your own details.

---

## 3. GitHub Remote

The `origin` remote is already configured and `main` tracks `origin/main`.
Never add, replace or remove a remote without explicit user approval.

Verify the configured remote:

```bash
git remote -v
```

Notes:
- Prefer **HTTPS with a personal access token** or **SSH keys**. Never paste tokens into a file or command history.
- If authentication fails, stop and ask the user — do not retry in a loop.
- Pushing still requires the explicit approval described in Sections 1 and 6.

---

## 4. Commit Conventions

Use **Conventional Commits**: `type(scope): short description`

| Type | Use for |
| --- | --- |
| `feat` | A new feature or module |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `test` | Adding or changing tests |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `chore` | Tooling, config, housekeeping |
| `build` | Build system or dependency changes |
| `perf` | Performance improvement |

Examples:

```
docs(plan): add project plan and git workflow
feat(categories): add category entity and create endpoint
fix(orders): prevent order placement when stock is zero
test(products): cover price validation rules
chore: update .gitignore for JetBrains files
```

Rules for messages:
- Imperative mood: "add", not "added" or "adds".
- Lowercase after the type, no trailing full stop.
- Subject line under ~72 characters.
- One logical change per commit.

---

## 5. Safe Staging and Committing

### Step 1 — See what changed
```bash
git status
git diff
```

### Step 2 — Stage explicitly, file by file
```bash
git add AGENTS.md
git add src/CommerceCore.Api/Program.cs
```

Stage each proposed file by explicit path. Do not use `git add .`, `git add -A`,
or directory-wide staging. Check `git status` before and after staging.

### Step 3 — Review exactly what is staged
```bash
git diff --staged
```

This is the last checkpoint before a commit. If you see a secret, a `bin/` folder, or an unrelated file, unstage it:

```bash
git restore --staged <file>
```

### Step 4 — Commit
```bash
git commit -m "feat(categories): add category entity and create endpoint"
```

If the commit needs a body:

```bash
git commit -m "feat(orders): add order placement" -m "Reduces product stock and records price snapshots."
```

---

## 6. Safe Pushing

Pushing publishes your work. Treat it as a release.

### Before every push
```bash
git status          # working tree is clean
git log --oneline -5
git diff origin/main..HEAD   # exactly what will be published
```

### Ask first
State clearly:
- which branch will be pushed,
- how many commits,
- a one-line summary of each.

Then **wait for the user's explicit "yes"**.

### Push
```bash
git push origin main
```

### Never
- `git push --force`
- `git push --force-with-lease`
- `git push --all` without approval
- pushing directly to a protected branch if a branch workflow is in use

### If a push is rejected
Do **not** force. Instead:
```bash
git pull --rebase origin main
# resolve conflicts, build, test, then push again
```
If conflicts are confusing, stop and ask the user.

---

## 7. Branching (when the project grows)

For now, work directly on `main` in small steps. Once modules get larger:

```bash
git switch -c feature/products-module
# ... work, commit ...
git switch main
git merge --no-ff feature/products-module
```

Branch naming:
- `feature/<module>` — new functionality
- `fix/<short-description>` — bug fixes
- `docs/<topic>` — documentation

---

## 8. What Must Never Be Committed

- `.env` files and any environment-specific settings
- Connection strings containing real credentials
- `bin/` and `obj/` folders
- `node_modules/`
- `.vs/`, `.idea/`, `*.user`, `*.suo`
- Logs, local databases (`.mdf`, `.ldf`), backups
- Certificates and private keys (`*.pfx`, `*.key`, `*.pem`)

`.gitignore` covers these — but `.gitignore` is a safety net, not a guarantee. Always check `git status` before staging.

---

## 9. Checklist Before Any Commit

- [ ] `git status` reviewed
- [ ] Only intended files staged (`git diff --staged` checked)
- [ ] No secrets, no `bin/`/`obj/`, no IDE files
- [ ] `dotnet build` passes
- [ ] `dotnet test` passes (if tests exist)
- [ ] Commit message follows the convention

## 10. Checklist Before Any Push

- [ ] All commits reviewed
- [ ] Build and tests green
- [ ] Branch and commit list reported to the user
- [ ] **User has explicitly approved the push**
- [ ] No force flags anywhere in the command
