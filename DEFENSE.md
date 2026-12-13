# Defence notes

## What it does

KernelPulse is a hardware and CUDA benchmark telemetry hub built for systems engineers and lab administrators. Engineers sign in via email/password or verified Google/GitHub OAuth, inspect active compute nodes and their maximum TDP wattage envelopes, optionally extract runtime and wattage metrics from raw profiler logs via Gemini 3.5 Flash-Lite (with deterministic regex fallback), and log or delete benchmark runs under strict service-layer power and ownership rules.

## The three files I will open

1. `src/services/runs.js` — enforces all domain rules (positive runtime and wattage validation, node TDP `WattageExceeded` rejection with 409, and creator-only `ForbiddenError` deletion with 403) in one place shared by both HTTP routes and MCP tools.
2. `src/services/auth.js` — implements salted `scrypt` password hashing with `crypto.timingSafeEqual`, HMAC-SHA256 session signing, OAuth `state` + PKCE `S256` generation, server-side Google/GitHub token exchange, and verified-email account linking.
3. `src/data/db.js` — isolates all database driver differences behind one async interface using native `pg.Pool` (with `pool.on('error')` and URL SSL normalization) for Neon PostgreSQL in production and in-memory `node:sqlite` for fast isolated automated tests.

## Decisions I can defend

- **Stack:** Node.js 22 (ES Modules), Express 5, `pg` for Neon PostgreSQL in production, built-in `node:sqlite` for isolated tests, and plain HTML/CSS/JS with zero frontend build step. Rejected React/Next.js and ORMs (Prisma) to eliminate build complexity and keep SQL, migrations, cookies, and error handling directly inspectable; would introduce a component framework only if the UI grew past ~10 stateful views.
- **Where the rules live:** Every business and authorization rule lives in `src/services/` (`runs.js`, `auth.js`, `nodes.js`, `parser.js`) and never in route handlers or MCP handlers. Rejected placing ownership or wattage checks in Express routes since `mcp-server/server.js` would bypass them; would only add a middleware check for coarse authentication (`requireAuth`), keeping resource ownership inside the service layer.
- **Authentication and authorization:** Local accounts use `node:crypto` `scryptSync` (16-byte random salt, 64-byte key) compared via `timingSafeEqual`, plus signed `HttpOnly`, `SameSite=Lax`, `Secure` (production) session cookies. Social sign-in uses server-side Google (OAuth 2.0 + `state` + PKCE `S256`) and GitHub (OAuth 2.0 + `state`) code exchange, linking to an existing email only when the provider marks the email verified (`403` otherwise). Rejected storing plaintext or SHA-256 hashes (too fast to brute-force), rejected trusting client headers (`X-User-Id`), and rejected `bcrypt` native addons to keep the Alpine Docker image single-stage and zero-compile; would switch to Argon2id if native dependencies were acceptable.
- **The model, and why that one:** Selected `gemini-3.5-flash-lite` in `src/services/parser.js` with a 15-second `AbortSignal.timeout` and a deterministic regex fallback (`fallbackParse`). Rejected larger reasoning models for latency and cost ($0.30/1M input, $2.50/1M output -> ~$0.000175/request) and rejected calling the model inside route handlers. Output is validated to be finite positive numbers before display and labelled explicitly as a suggestion; would switch models only if parsing multi-page binary profiler traces required higher accuracy.
- **What the MCP server exposes, and what it deliberately does not:** `mcp-server/server.js` exposes `list_hardware_nodes`, `query_profiling_runs`, and `log_benchmark_run` (plus Exercise 1's lecture tools), each calling `src/services/` under a single ordinary user (`MCP_USER_ID`, `role: 'engineer'`). It deliberately does not expose raw SQL, admin role escalation, or cross-user run deletion so an agent cannot bypass TDP or ownership rules.
- **The database shape:** Three normalized tables (`users`, `nodes`, `runs`) delivered as numbered SQL migrations (`001_create_users_and_nodes.sql`, `002_create_runs.sql`, `003_seed_nodes.sql`). `runs` forms the many-to-many join entity between `users` and `nodes` with `ON DELETE CASCADE` foreign keys and parameterized queries (`?` translated to `$1..$n` for PostgreSQL). Rejected NoSQL or manual schema edits so migrations remain reproducible across Neon and SQLite.

## How I know it works

- **Automated traceability & coverage:** `npm test` runs 27 automated tests across `test/auth.test.js`, `test/parser.test.js`, `test/runs.test.js`, and `test/traceability.test.js` covering every acceptance criterion `[AC-1]` through `[AC-15]`, fake-client model tests, and auth/OAuth edge cases. `npm run coverage` enforces 100.00% line/branch/function coverage on `src/services/**` and reports 88.10% line / 83.90% branch coverage on `src/**`. Coverage proves every service branch ran, though it cannot by itself prove assertion strength—which is verified by explicit status/body assertions and mutation checks.
- **CI & live verification:** Proved the CI coverage gate blocks bad pushes (commit `18e947e` red -> `b65dfb5` green). Verified live on `https://webdev-273223026.onrender.com`: `/health` `200` (and `503` when DB is down), `404` on unknown routes, `400` on malformed JSON, `401` on unauthenticated `POST /api/runs`, `403` on cross-account `DELETE /api/runs/5`, run ID `5` persistence across Render Manual Deploy, GitHub and Google OAuth sign-in, and `12/12` MCP checks.

## What is wrong with it

Ranked by risk from `READINESS.md`:
1. **No rate limiting (High):** `/api/auth/login`, `/api/auth/register`, and `/api/runs/parse` lack per-IP throttling against brute-force or quota exhaustion.
2. **Free-tier cold starts (Medium):** Render Free spins down after 15 minutes (~50s wake-up) and Neon suspends idle computes.
3. **Stateless session cookies cannot be individually revoked server-side (Medium):** A copied cookie stays valid for 7 days until expiry or secret rotation.
4. **No automated Playwright/E2E browser tests in CI (Low):** UI states and keyboard navigation are verified manually rather than in GitHub Actions.

## The thing in this repository I did not write and cannot explain

The internal C++ implementation of Node 22's experimental `node:sqlite` (`DatabaseSync`) module and Express 5's `body-parser`/`raw-body` async stream decoding pipeline. I understand how our code invokes `sqliteDb.prepare()` and catches `SyntaxError` with `status === 400`, but I cannot explain the internal VFS/event-loop mechanics inside those dependencies line by line.
