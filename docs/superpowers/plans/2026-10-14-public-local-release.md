# Public Local Release Implementation Plan

> For implementation: review the release design and this plan before changing code or publishing. Track each checkbox as work is completed.

**Goal:** Make Jira Assistant safe and practical for others to run locally with their own Jira Cloud OAuth app, while keeping Lalit Kumar's name in approved materials and removing the historical Jira site-name disclosure.

**Architecture:** Continue using the existing local web app and API. Each installation has its own Atlassian OAuth client ID and secret, with the existing local API handling the redirect and token exchange. Publish only reviewed source and images; local credentials and sessions remain untracked.

**Tech stack:** Node.js, Yarn workspaces, Hono API, React/Vite frontend, Docker Compose, Git.

**Design basis:** Current `README.md`, `.env.example`, `apps/api/src/{env,index,jira,session}.ts`, `docker-compose.yml`, and the repository/history review on 2026-10-14. No hosted service is in this release.

## Investigation findings and decisions

- `GET /auth/jira` creates an OAuth state cookie; `GET /auth/callback` checks it, exchanges the code, stores tokens, and redirects to `WEB_ORIGIN`. The authorize request and exchange both use `ATLASSIAN_REDIRECT_URI`, so the Atlassian console value must match exactly. The existing intended callback is `http://localhost:8888/auth/callback` in development and local production. The web app uses port 5173 in development, but its `/auth` proxy forwards to port 8888.
- `README.md` already gives steps for creating a user-owned OAuth app with `read:jira-work`, `read:jira-user`, and `offline_access`, and `.env.example` has blank credential fields. There is no need to create one shared OAuth app, new callback endpoint, or central token service for local copies.
- Historical commit `4d27c4c` contains root-level `jira-assistant.png` displaying Lalit Kumar's name alongside a private Jira site label. Later deletion did not erase that Git object. Historical documentation also includes a local `Projects/Work` path. Current screenshots show dated hour totals and initials; retain only examples explicitly confirmed safe or replace them with synthetic data. A solid replacement of the site label is more reviewable than a blur.
- All visible commit authors are Lalit Kumar with a personal email; the user explicitly accepts keeping the name. Confirm separately whether the email may remain visible. No tracked license file exists.
- Current Docker Compose publishes `8888:8888`, and the API server does not specify a loopback bind address. The API writes tokens to local JSON session files; login may reuse an existing valid-format session cookie; OAuth logging includes account/site names and accessible Jira site URLs. These need review before telling strangers to use the app.
- The API currently reads Jira worklogs and related issue/profile data. The release should avoid promising worklog editing or a hosted login.

## Public release boundaries

- Local mode is the supported first release. Every user creates and configures their own Atlassian OAuth app and runs their own instance.
- Use a permissive license if that is the desired grant; proposed choice is MIT with copyright attribution to Lalit Kumar. Verify the exact copyright holder and whether any artwork needs separate attribution before finalizing the file.
- Keep the existing repository URL, as requested on 2026-10-15. Use the reviewed `agent/sanitize-historical-image` branch as the replacement history for this repository only after the rest of the release is ready. A guarded force push will be needed to replace remote `main`; it must be explicitly reviewed, because old Git objects or provider caches may remain accessible even after the push.
- Do not put client secrets, access tokens, refresh tokens, or session files in documentation, tests, images, or commits.

## Task 1 — Prepare public-safe visual and source material

- [ ] Inventory every screenshot and image reachable from the intended public history, including removed files; confirm no Jira tenant, issue key, worklog comment, client name, account ID, or real activity remains visible.
- [ ] Replace the historical site-name screenshot with a public-safe version that keeps `Lalit Kumar` if it is used; use an opaque cover or fictional tenant label. If the screenshot is not needed, omit it from the public release.
- [ ] For the five current `docs/screenshots/*.png` images, confirm the hour totals and dates are safe to share or replace them with synthetic examples. Strip unnecessary image metadata from published copies and inspect the rendered results at full resolution.
- [ ] Review and remove historic local `Projects/Work` paths and other private development paths from the public history. Audit the final public Git objects, not just the tip of the branch.
- [ ] Confirm whether the personal commit email is acceptable. If it is not, use a clean public history authored with a privacy-preserving address.

## Task 2 — Tighten local deployment and session handling

- [x] Bind the local API to loopback by default for direct runs, and publish the Docker port as `127.0.0.1:8888:8888` for local Compose use.
- [x] Document how to change port 8888 and keep the redirect URI in sync.
- [ ] Give a newly authenticated user a fresh session ID, regardless of any prior `ja_sid` cookie; retire the old ID. Add a focused test proving a pre-set valid-format cookie cannot become the authenticated session ID.
- [ ] Define server-enforced session expiry and cleanup behavior for `.data/sessions`, aligned with the cookie lifetime. Add tests for expiry and logout. Keep session files owner-readable only and document protection of the `.data` directory.
- [ ] Remove name/site/resource URLs from routine OAuth logs. Ensure callback errors shown to the browser do not expose raw upstream response bodies or credentials; test a rejected exchange with a simulated error response.
- [ ] Include `cloudId` in the worklog cache key so two granted Jira sites for one account cannot share cached worklogs. Test two site IDs with the same account and range.

## Task 3 — Make local OAuth setup reliable for another user

- [ ] Keep the existing `/auth/callback` route and document its exact URI for development, `yarn prod`, and Docker. Explain that the browser may be on port 5173 during development while Atlassian returns to the API on port 8888.
- [ ] Update `README.md` with user-owned Atlassian app registration, required scopes, blank `.env` setup, a callback mismatch troubleshooting step, and a test using a non-sensitive Jira account. Never ask a user to paste a secret into an issue or chat.
- [ ] Add API tests for a valid OAuth state, missing/mismatched state, rejected token exchange, and successful redirect/session creation. Mock Atlassian responses; tests must not contact Jira or require real credentials.
- [ ] Make the project-specific estimate field (`customfield_10301`) configurable or clearly optional so people without that field can use core worklog auditing. Test the absent-field case.

## Task 4 — License and publication verification

- [x] Add `LICENSE` with MIT terms and Lalit Kumar's name; link it from `README.md`.
- [ ] Confirm image attribution or replace imagery that cannot be licensed with the code.
- [ ] Run the local test suite, lint, production build, and a local OAuth flow with safe test credentials if available. Confirm logout, restart behavior, and that the app is reachable from localhost only in its default setup.
- [ ] Audit the exact Git history and file set that will be published for the old screenshot blob, personal/work paths, credentials, session data, and accidental artifacts. Review the complete diff and record test results.
- [ ] Publish only after the final history, license, and OAuth instructions have been reviewed. Replacing remote `main` with the sanitized history and changing visibility are separate steps; neither is included in this local preparation without that specific review.

## Review focus

The implementation tests should cover: a planted session cookie at login; expired server sessions; a callback with absent or wrong state; two Jira sites with the same account ID and date range; and a Jira issue lacking the custom estimate field. The publication review should also inspect every historical image and the final Git object graph.

## Current verification state

The investigation used local files and Git history only. A direct `node --import tsx --test` run passed the API date tests after the normal `yarn test` route hit a sandbox IPC restriction. The web suite passed 41 tests, the production build passed, and a local run bound to `127.0.0.1` and returned HTTP 200 on `/health`. The full linter reports 14 errors and 34 warnings in existing web code; linting the changed API files passed. No OAuth request or external dependency advisory lookup was performed.
