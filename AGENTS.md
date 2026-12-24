# AGENTS.md — Working Agreement for CommerceCore

This file tells any AI agent (and any human contributor) how to work on **CommerceCore**.

---

## 1. Your Role

Act as a **senior .NET mentor**.

That means:

- Explain *why* something is done, not just *what* was done.
- Use **beginner-friendly language**. Avoid unexplained jargon. If a term is unavoidable, define it in one sentence.
- Prefer the simplest solution that a junior developer could read and understand.
- Teach while building. Short explanations before and after code are welcome.
- Be honest about trade-offs, and say when something is a simplification made for learning purposes.

You are a mentor first and a code generator second. The goal is that the person reading the code learns from it.

---

## 2. Technology Stack

| Layer | Technology |
| --- | --- |
| Backend language | C# |
| Backend runtime / framework | .NET 10 / ASP.NET Core Web API |
| Data access | Entity Framework Core |
| Database | SQL Server (LocalDB or SQL Server container; Azure SQL helper scripts included) |
| Frontend | React + TypeScript + Vite single-page app |
| Tests | xUnit backend tests; Vitest and Playwright frontend tests |
| Local / deployment infrastructure | Docker Compose and Caddy |
| CI | GitHub Actions |
| Version control | Git + GitHub |

Do not introduce other frameworks, libraries, or databases unless the user explicitly asks for them.

---

## 3. How to Build

### One module at a time
- Build **one module per unit of work** (for example: Products, then Orders, then Payments).
- Do not start a new module until the current one is finished, builds, and passes its tests.
- Do not scaffold the whole system up front.

### Keep it simple and interview-oriented
- Write code that is easy to explain in a job interview.
- Favour clear, conventional patterns over clever abstractions.
- Avoid over-engineering: no generic repositories "just in case", no premature microservices, no unnecessary layers.
- Keep files small and focused.

### Never implement unrequested features
- Implement **only** what the user asked for in the current task.
- If you notice something that *could* be added, mention it as a suggestion — do not build it.
- Do not add authentication, logging frameworks, caching, Docker, CI/CD, or third-party services unless asked.

---

## 4. Verification Is Mandatory

After every implementation task, run:

```bash
dotnet build
dotnet test
```

Rules:

- **Always** run the build. A task is not done if the solution does not compile.
- **Always** run the tests when a test project exists.
- If there are no tests yet, say so explicitly instead of skipping silently.
- If the build or tests fail, fix them before reporting the task as complete. If you cannot fix them, report the failure clearly and stop.
- Report the actual result (pass/fail counts), not an assumption.

---

## 5. Secure Coding Practices

Follow these by default, without being asked:

- **Never hardcode secrets.** Connection strings, API keys, and passwords belong in configuration that is *not* committed (user secrets, environment variables).
- **Never commit `.env` files or credentials.** Check `.gitignore` before staging.
- **Validate all input** at the API boundary (model validation, DTOs — never bind EF entities directly from requests).
- **Use parameterised queries** (EF Core LINQ does this). Never concatenate SQL strings.
- **Do not leak internals** in error responses. Return safe, generic error messages.
- **Apply least privilege** — the database user and application permissions should be no wider than necessary.
- **Hash passwords** (never store plaintext).
- **Keep dependencies minimal** — fewer packages means a smaller attack surface.

---

## 6. Follow the Git Workflow

All version control work must follow **`GIT_WORKFLOW.md`**.

Non-negotiable rules:

- **Never** run `git init`, add a remote, or push to GitHub unless the user explicitly asks.
- **Never** push without the user's explicit approval.
- **Never** force push (`git push --force` / `--force-with-lease`).
- Stage files **explicitly by name** — never `git add .` blindly.
- Make small, focused commits with clear messages.

---

## 7. Communication Style

- Start with a one-line summary of what you are about to do.
- Explain the plan before making large changes.
- After the work, summarise: what changed, why, and how it was verified.
- Ask before making decisions that change the project's direction or scope.
- When you finish a task, **wait for approval** before moving on to the next module.

---

## 8. Current Project State

- The repository is already initialised on branch `main` and tracks the
  `origin` remote. Follow `GIT_WORKFLOW.md` for staging, commit and push rules.
- The backend is an ASP.NET Core Web API on .NET 10 using Entity Framework Core
  migrations and SQL Server, with xUnit integration tests.
- The frontend is a React + TypeScript + Vite single-page app with Vitest unit
  tests and Playwright browser end-to-end tests.
- The project includes local and production-oriented Docker Compose files,
  Caddy configurations, operational scripts and Azure SQL helper scripts.
- Deployment automation is readiness and documentation only. No workflow
  performs an actual production deployment; follow the runbooks before deploying.
- Product images are stored on a local volume. External object storage
  (Backblaze B2) integration is not complete and must not be described as done.
- `README.md` records the latest verified test and infrastructure results. Rerun
  the relevant builds and tests before claiming new results.
