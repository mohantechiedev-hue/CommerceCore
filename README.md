# CommerceCore

**Enterprise E-Commerce & Order Management System**

CommerceCore is a learning-focused, production-style backend for an online store.
It covers the parts of e-commerce that matter most in real systems: a product catalogue,
customer accounts, a shopping cart, order placement, inventory rules, and payments.

The project is built **one module at a time**, with clean, readable code and a disciplined
Git workflow. It is designed to be understood — not just to run.

> **Status:** Planning stage. Only project documentation exists. No backend code yet.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Language | C# |
| Framework | .NET 10 |
| Web API | ASP.NET Core Web API |
| ORM | Entity Framework Core |
| Database | SQL Server |
| Version control | Git + GitHub |

---

## Project Objectives

1. Build a realistic e-commerce and order-management backend with a mainstream .NET stack.
2. Practise clean API design, relational data modelling, and business-rule enforcement.
3. Keep the code simple, well-structured, and easy to explain — suitable for interviews and a portfolio.
4. Apply secure coding practices: no hardcoded secrets, validated input, least privilege.
5. Follow a disciplined Git workflow: small commits, no force pushes, approval before pushing.
6. Deliver the system module by module, each one complete and tested before the next.

---

## Planned Modules

1. Project foundation
2. Categories
3. Products
4. Customers
5. Authentication & authorisation
6. Shopping cart
7. Orders
8. Inventory
9. Payments
10. Reporting

See **[PROJECT_PLAN.md](PROJECT_PLAN.md)** for full requirements, entities, API design, and phases.

---

## Project Documents

| File | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | How contributors (and AI agents) should work on this project |
| [PROJECT_PLAN.md](PROJECT_PLAN.md) | Objectives, requirements, roles, modules, entities, API plan, phases |
| [GIT_WORKFLOW.md](GIT_WORKFLOW.md) | Git initialisation, remote setup, commit conventions, safe pushing |
| [README.md](README.md) | This file — introduction, stack, objectives, setup |

---

## Setup Instructions

> **To be completed later.** The backend does not exist yet, so there is nothing to install or run.

This section will be filled in during **Phase 1 — Foundation** and will cover:

- [ ] Prerequisites (.NET 10 SDK, SQL Server, IDE)
- [ ] Cloning the repository
- [ ] Restoring dependencies
- [ ] Configuring the database connection (via user secrets / environment variables — never committed)
- [ ] Applying EF Core migrations
- [ ] Running the API
- [ ] Running the tests

---

## Getting Started (for now)

1. Read [AGENTS.md](AGENTS.md) to understand how work is done here.
2. Read [PROJECT_PLAN.md](PROJECT_PLAN.md) to understand what is being built.
3. Read [GIT_WORKFLOW.md](GIT_WORKFLOW.md) before touching Git.
4. Wait for approval before any code or Git work begins.

---

## License

Not decided yet.
