# KernelPulse - Hardware & CUDA Benchmark Lab

## Project option
Lab booking.

## Goals
- A systems engineer signs in, views active target hardware nodes (CPUs, GPUs, embedded boards), and logs or manages profiling runs.
- An administrator registers compute nodes with wattage limits and reviews all benchmark execution logs.

## Non-goals
- No cloud billing or payment gateway: all compute benchmarking resources are free internal testbenches.
- No email or push notifications: engineers check benchmark statuses directly via the web dashboard or MCP server.
- No mobile native application: one responsive web UI that renders cleanly across desktop and mobile browsers.

## Constraints
- Node.js 22 (ES Modules) with Express backend, PostgreSQL on Neon in production (isolated in-memory `node:sqlite` for automated tests), and plain HTML/CSS/JS on the frontend.
- Passwords are hashed with `node:crypto` `scrypt` using a per-user random salt and verified with `crypto.timingSafeEqual`; plaintext passwords are never stored.

## The model feature
Model: Gemini 3.5 Flash-Lite, called from `src/services/parser.js` (outside the HTTP layer) with a 15-second `AbortSignal.timeout`.
Input: Only the raw terminal log snippet (`nvprof`, `perf`, or compiler output) pasted by the engineer leaves the app. No user email, ID, password, or database rows are sent to the model provider.
Output: Extracted `runtimeMs` and `wattage` metrics validated to be finite positive numbers before display, labelled explicitly as a suggestion until confirmed by the engineer.
When it fails: Timeouts, 429 rate limits, or missing `GEMINI_API_KEY` automatically run a deterministic regex fallback parser and show a warning banner while leaving all form fields editable for manual entry.

## Auth
Local: email and password authentication stored as salted `scrypt` hashes in the `users` table, issuing an `HttpOnly`, `SameSite=Lax` (`Secure` in production) HMAC-SHA256 signed session cookie.
Provider: Sign in with Google (OAuth 2.0 Authorization Code + `state` + PKCE `S256`) and GitHub (OAuth 2.0 + `state`) on the server.
Linking: Matched on email address only when the provider confirms `email_verified === true` (or `primary && verified` on GitHub); unverified addresses are rejected with 403 and never linked.

## MCP tools
| Tool | What it does | Who may call it |
| --- | --- | --- |
| list_hardware_nodes | Lists active registered compute targets with their architecture, memory capacity, and wattage envelope. | Any signed-in user |
| query_profiling_runs | Returns historical CPU and CUDA profiling runs for the authenticated session, including execution time and wattage. | Any signed-in user |
| log_benchmark_run | Records new benchmark metrics for a hardware node, validating that power draw fits within node wattage limits. | Systems engineer |

## UI
Plain HTML, CSS design tokens (`public/tokens.css`), and vanilla JavaScript (`public/app.js`). Three views: Sign In (`/login`), Active Hardware Nodes (`/nodes`), and Benchmark Runs & Profiler Parser (`/runs/new`). The checklist lives in `docs/UI.md`.

## Acceptance criteria
[AC-1] A signed-in engineer who opens /nodes sees only active hardware targets with architecture, memory, and wattage limits.
[AC-2] An engineer who logs a benchmark run exceeding the target node's maximum TDP wattage receives a 409 Conflict error.
[AC-3] An administrator who views /runs sees all recorded runs, while a regular engineer sees only their own benchmarks.
[AC-4] An engineer submitting a benchmark without specifying execution time receives a 422 Unprocessable Entity error.
[AC-5] Signing in with Google using an email that already has a local password account links to that existing record without creating a second user.
[AC-6] With no GEMINI_API_KEY configured, uploading a log leaves form fields editable with a warning banner rather than throwing a 500 error.
[AC-7] The MCP tool log_benchmark_run rejects an invalid hardware ID with the same error message returned by the REST API.
[AC-8] Deleting a profiling run frees the reserved hardware time slot, allowing new benchmark logs to be recorded.

### Slice 1: sign-in and hardware nodes list
[AC-9] A visitor who opens /nodes without signing in is redirected to /login with a 302 redirect.
[AC-10] After signing in with a seeded account, /nodes displays the three seeded hardware targets with name, architecture, memory, and wattage limits formatted in Watts.
[AC-11] Deleting one node row directly in the database and reloading /nodes removes that node from the rendered table.
[AC-12] An engineer who submits a benchmark with valid runtime and wattage within the node's TDP receives a 201 Created response.
[AC-13] An engineer who submits a benchmark exceeding the node's maximum TDP wattage envelope receives a 409 Conflict response.
[AC-14] An unauthenticated request to POST /api/runs returns a 401 Unauthorized response.
[AC-15] A user attempting to delete another engineer's recorded benchmark run receives a 403 Forbidden response.

## Traceability
| Criterion | Test |
| --- | --- |
| [AC-1] | `test/traceability.test.js` |
| [AC-2] | `test/traceability.test.js` |
| [AC-3] | `test/traceability.test.js` |
| [AC-4] | `test/traceability.test.js` |
| [AC-5] | `test/traceability.test.js` |
| [AC-6] | `test/parser.test.js`, `test/traceability.test.js` |
| [AC-7] | `test/traceability.test.js` |
| [AC-8] | `test/traceability.test.js` |
| [AC-9] | `test/traceability.test.js` |
| [AC-10] | `test/traceability.test.js` |
| [AC-11] | `test/traceability.test.js` |
| [AC-12] | `test/runs.test.js` |
| [AC-13] | `test/runs.test.js` |
| [AC-14] | `test/runs.test.js` |
| [AC-15] | `test/runs.test.js` |

## Architecture
- Requests arrive through two front doors: Express HTTP routes (`src/routes/auth.js`, `src/routes/nodes.js`, `src/routes/runs.js`) and JSON-RPC stdio tool calls (`mcp-server/server.js`).
- Both entry points pass an authenticated `userId` (from the signed `HttpOnly` session cookie or `MCP_USER_ID`) into `src/services/`.
- All domain rules—positive runtime/wattage checks, TDP wattage envelope enforcement (`WattageExceeded` -> 409), creator-only deletion (`ForbiddenError` -> 403), `scrypt` password verification, verified-email OAuth linking, and timed-out Gemini 3.5 Flash-Lite parsing with deterministic regex fallback—live exclusively in `src/services/`.
- Parameterized SQL queries live exclusively in `src/data/` (`db.js`, `users.js`, `nodes.js`, `runs.js`), targeting PostgreSQL (`pg.Pool`) in production and `node:sqlite` in isolated automated tests.

### Screen Architecture & Rendering Strategy

| Screen / Route | Rendered | Rationale | What the User Sees While Waiting |
| --- | --- | --- | --- |
| Sign In (`/login`) | Browser-rendered (`public/index.html` + `public/app.js`) | Static shell loads immediately and handles inline sign-in/registration error messages without full page reloads. | Immediate form render with inline spinner banner while `/api/auth/login` or `/api/auth/register` runs. |
| Hardware Nodes (`/nodes`) | Server auth gate (`302` if unauthenticated) + Browser-rendered list | Server blocks unauthenticated visitors at `/nodes`, while client fetch enables skeleton loading, empty-state guidance, and retry on network failure. | Three fixed-height shimmer skeleton cards (shown within 100ms) reserving card space to prevent layout shift. |
| Benchmark Runs & Profiler Parser (`/runs/new`) | Server auth gate + Browser-rendered interactive form and list | Keeps manual form fields editable during slow AI extraction or cold starts and updates the run list immediately after create/delete without reloading. | Spinner banner ("Thinking — parsing profiler log...") for AI extraction and skeleton cards for the run list. |

## Spec vs result
Passed: Local scrypt authentication, server-side OAuth code exchange with state/PKCE and verified-email linking, 302 redirect on unauthenticated `/nodes`, active node listing with watt units, TDP wattage enforcement (409), creator-only deletion (403), Gemini parser timeout/fallback, and async dual PostgreSQL/SQLite persistence.
Missed: Earlier draft used synchronous shell-outs (`execSync`) for Postgres and trusted an `X-User-Id` header; both were replaced with native async `pg.Pool` and signed `HttpOnly` session cookies.
Changed: Updated database engine from SQLite-only to Neon PostgreSQL in production with isolated in-memory SQLite for automated tests.
