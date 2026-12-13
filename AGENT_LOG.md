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

## 2026-11-15 · Gemini AI Profiler Log Parser Feature
- Goal: Implement `src/services/parser.js` utilizing Gemini 2.5 Flash API with timeout, fallback heuristics, and model output validation (`[AC-6]`).
- Delegated: Parser service implementation, fetch mocking in unit tests, and error handling.
- Checkpoints: Verified timeout handling with `AbortSignal.timeout`, deterministic fallback on missing API key.
- Went wrong: Model output contained markdown code blocks that failed direct JSON parsing.
- Changed by hand: Added regex cleaning to strip markdown code fences (`\`\`\`json ... \`\`\`) before `JSON.parse`.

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

## 2026-12-13 · Containerization, Health Checks, & Final Polish
- Goal: Create single-stage Dockerfile (`node:22-alpine`), `.dockerignore`, health check endpoint (`GET /health`), global error handling, and complete documentation update.
- Delegated: Dockerfile authoring, health check implementation, error middleware, and `SPEC.md` architecture table.
- Checkpoints: Verified `docker build`, container health check returning 200 `{"status":"ok","db":"ok"}`, and 28/28 passing test suite.
- Went wrong: Initial container health check failed when default `.env.example` pointed to non-existent PostgreSQL host.
- Changed by hand: Documented SQLite vs PostgreSQL environment configuration and verified health check success.
