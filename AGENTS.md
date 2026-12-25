# Repository Guidelines

## Project Overview

Jira Assistant is a personal, local-first pnpm workspace monorepo for working with Jira Cloud (starting with Worklog Auditor).

## Structure

- `apps/` — workspace packages (`@jira-assistant/api`, `@jira-assistant/web`)
- `scripts/` — helper and production launch scripts (`start-prod.zsh`)
- `docs/` — project documentation
- `Dockerfile`, `docker-compose.yml` — container setup
- `.env.example` — environment template (never commit real `.env` files)

## Development & Checks

Use `pnpm`:

- `pnpm dev` — run API and web dev servers concurrently (`dev:api`, `dev:web` individually)
- `pnpm build` — build API and web packages
- `pnpm test` — run API and web test suites
- `pnpm lint` / `pnpm lint:fix` — run Biome check
- `pnpm lint:types` — run ESLint
- `pnpm format` / `pnpm format:check` — format or check with Biome
- `pnpm check` — run `lint`, `lint:types`, and `test`

## Commit & Security Guidelines

- Never commit `.env` files, Jira tokens, or credentials.
- Follow strict Conventional Commits (enforced via `.githooks/commit-msg`):
  - Header max 52 chars: `type(optional-scope): lowercase imperative subject` (no trailing period)
  - Optional body separated by one blank line, wrapped at 72 chars (URLs exempt)
  - No `Co-authored-by` or AI attribution trailers
- Do not commit or push unless explicitly asked.
