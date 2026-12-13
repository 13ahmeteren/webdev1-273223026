# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

## 2026-10-12 · Project Kickoff & Architecture Setup
- Goal: Initialize KernelPulse project structure, SPEC.md requirements, and three-layer architecture boundaries.
- Delegated: Project scaffolding, `SPEC.md` authoring, and CI workflow setup.
- Checkpoints: Verified folder structure (`src/routes`, `src/services`, `src/data`, `mcp-server`) and GitHub Actions CI configuration.
- Went wrong: Initial CI test run complained about missing package scripts.
- Changed by hand: Added npm test and coverage scripts to package.json.

## 2026-10-19 · Slice 1: Sign-in & Hardware Nodes List
- Goal: Implement sign-in and hardware nodes list per SPEC.md slice 1 (`[AC-1]`, `[AC-9]`, `[AC-10]`, `[AC-11]`).
- Delegated: Database schema for nodes, nodes service and data layers, unauthenticated redirect middleware.
- Checkpoints: Reviewed plan, verified SQLite nodes table, tested unauthenticated redirect.
- Went wrong: Node wattage formatting was raw numbers without units in the UI.
- Changed by hand: Added explicit watt units ("W") to table cells and clarified `[AC-10]` in `SPEC.md`.

## 2026-10-22 · Database Schema Constraints & Foreign Key Verification
- Goal: Tighten `nodes` and `runs` table constraints and verify referential integrity on deletes.
- Delegated: Review of `migrations/001_create_users_and_nodes.sql` and `migrations/002_create_runs.sql`.
- Checkpoints: Executed migrations against fresh `:memory:` SQLite instances with `PRAGMA foreign_keys = ON`.
- Went wrong: Deleting a test node failed when dependent run rows existed without cascade behavior.
- Changed by hand: Added `ON DELETE CASCADE` to `user_id` and `node_id` foreign keys in `migrations/002_create_runs.sql`.

## 2026-10-27 · Benchmark Run Logging & Wattage Envelope Enforcement
- Goal: Build runs table migration (`migrations/002_create_runs.sql`), wattage envelope service rule (`[AC-2]`, `[AC-13]`), REST API endpoints, and tests.
- Delegated: Migration creation, `src/data/runs.js`, `src/services/runs.js`, and `src/routes/runs.js`.
- Checkpoints: Plan review, migration run on empty DB, tests green before commit.
- Went wrong: Missing user ownership check allowed unauthorized deletion attempts.
- Changed by hand: Added `403 Forbidden` authorization check in `deleteRun` service method.

## 2026-11-03 · MCP Server Conformance & Service Layer Reuse
- Goal: Wire MCP server tools (`list_hardware_nodes`, `query_profiling_runs`, `log_benchmark_run`) to service functions without direct DB access.
- Delegated: `mcp-server/server.js` implementation and MCP protocol conformance checks.
- Checkpoints: Verified MCP handshake, tool listing, and service-layer delegation.
- Went wrong: MCP tool parameter validation threw uncaught exceptions on missing fields.
- Changed by hand: Added robust input validation matching REST API error responses (`[AC-7]`).

## 2026-11-08 · Service-Layer Branch Coverage Audit
- Goal: Close uncovered error branches in `src/services/runs.js` and `src/services/nodes.js`.
- Delegated: Drafted negative-value and missing-record test cases for `test/runs.test.js`.
- Checkpoints: Ran `node --test --experimental-test-coverage` against `src/services/**`.
- Went wrong: `wattage <= 0` and `deleteRun` missing-ID branches remained uncovered despite 100% line hits on happy paths.
- Changed by hand: Added explicit `ValidationError` and `NotFoundError` assertions in `test/runs.test.js` to reach 100% branch coverage.

## 2026-11-15 · Gemini AI Profiler Log Parser Feature
- Goal: Implement `src/services/parser.js` utilizing Gemini 2.5 Flash API with timeout, fallback heuristics, and model output validation (`[AC-6]`).
- Delegated: Parser service implementation, fetch mocking in unit tests, and error handling.
- Checkpoints: Verified timeout handling with `AbortSignal.timeout`, deterministic fallback on missing API key.
- Went wrong: Model output contained markdown code blocks that failed direct JSON parsing.
- Changed by hand: Added regex cleaning to strip markdown code fences (`\`\`\`json ... \`\`\`) before `JSON.parse`.

## 2026-11-21 · Profiler Fallback Edge-Case Hardening
- Goal: Ensure `src/services/parser.js` handles HTTP 429, empty Gemini candidates, and negative model outputs safely.
- Delegated: Fake-client unit test matrix in `test/parser.test.js`.
- Checkpoints: Verified all failure paths fall back to deterministic regex parsing or throw `ValidationError` without hitting the live API.
- Went wrong: Model response with empty `parts[0].text` threw an unhandled `TypeError` instead of triggering fallback.
- Changed by hand: Guarded `data.candidates[0].content.parts[0].text` extraction in `src/services/parser.js` and added a regression test.

## 2026-11-28 · Two-Way Authentication & Database Multi-Backend Support
- Goal: Implement local scrypt authentication, session cookies, OAuth PKCE/state handling, account linking (`[AC-5]`), and multi-backend DB support (`node:sqlite` + `pg`).
- Delegated: `src/config.js`, `src/data/db.js`, `src/data/users.js`, `src/services/auth.js`, and `src/routes/auth.js`.
- Checkpoints: Tested scrypt timing-safe comparisons, wrong password 401, OAuth unverified email rejection (403), and account linking.
- Went wrong: Pre-existing SQLite test schemas lacked authentication columns.
- Changed by hand: Added defensive `ALTER TABLE` statements in migration runner to automatically add auth columns on startup.

## 2026-12-05 · Browser UI Implementation & The Four States
- Goal: Build responsive browser UI in `public/` adhering to UI checklist (tokens, accessibility, 380px/768px/1280px responsiveness, Loading/Empty/Error/Success states, and Gemini thinking/parsing feedback).
- Delegated: `public/tokens.css`, `public/style.css`, `public/index.html`, and `public/app.js`.
- Checkpoints: Verified touch targets (>= 44px), contrast ratios (>= 4.5:1), skeleton loaders, and form accessibility labels.
- Went wrong: Static file routing clashed with client-side SPA route fallbacks.
- Changed by hand: Configured Express static serving and explicit SPA route fallbacks in `src/app.js`.

## 2026-12-09 · Dark Theme Tokens & Keyboard Accessibility Pass
- Goal: Verify contrast ratios (>= 4.5:1), 44px touch targets, and keyboard-only navigation across `/login`, `/nodes`, and `/runs/new`.
- Delegated: Consolidated CSS design tokens in `public/tokens.css` and ARIA live regions in `public/index.html`.
- Checkpoints: Tabbed through sign-in, node selection, run submission, and sign-out; inspected contrast in Chrome DevTools.
- Went wrong: Focus outline was barely visible against dark-mode card borders.
- Changed by hand: Set `--color-focus: #60a5fa` under `[data-theme="dark"]` with a 3px `:focus-visible` outline and 2px offset.

## 2026-12-13 · Containerization, Health Checks, & Final Polish
- Goal: Create single-stage Dockerfile (`node:22-alpine`), `.dockerignore`, health check endpoint (`GET /health`), global error handling, and complete documentation update.
- Delegated: Dockerfile authoring, health check implementation, error middleware, and `SPEC.md` architecture table.
- Checkpoints: Verified `docker build`, container health check returning 200 `{"status":"ok","db":"ok"}`, and 28/28 passing test suite.
- Went wrong: Initial container health check failed when default `.env.example` pointed to non-existent PostgreSQL host.
- Changed by hand: Documented SQLite vs PostgreSQL environment configuration and verified health check success.

## 2026-12-13 · Exercise 4 deployment, OAuth, and readiness fixes
- Goal: Migrate from SQLite to Neon PostgreSQL, implement real OAuth and UI states, containerize, and deploy to Render.
- Delegated: First drafts of PostgreSQL adapter, OAuth routes, Dockerfile, UI screens, and readiness docs.
- Checkpoints: Built and ran Docker image locally, verified 200/503/400/401/403 responses with curl, proved CI coverage gate red (18e947e) then green (b65dfb5), verified Neon persistence across redeploy (run ID 5), and tested Google and GitHub OAuth live.
- Went wrong: Initial agent generated a broken sync `execSync` bridge calling a nonexistent `src/data/pg_query.mjs`, trusted an unauthenticated `X-User-Id` header, faked OAuth callbacks from query parameters, ran `npm ci` unconditionally in `Dockerfile` without a committed lockfile, and fabricated outdated claims (`style.css`, `Zod`, `90s` timeout, wrong URL/pricing) in `READINESS.md` and `docs/UI.md`.
- Changed by hand: Rotated exposed Neon credentials, fixed `PUBLIC_BASE_URL` typo in Render, replaced `src/data/db.js` with native async `pg.Pool`, fixed `0.0.0.0` binding in `src/server.js`, captured real UI screenshots, and rewrote `READINESS.md`, `docs/UI.md`, and `DEFENSE.md` from verified outputs.