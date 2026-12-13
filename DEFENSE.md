# Defence notes

## What it does
KernelPulse is a hardware telemetry and CUDA benchmark scheduler designed for systems engineers and administrators. It allows engineers to sign in, inspect available compute accelerators and CPUs with their architecture and maximum TDP wattage envelopes, paste or upload kernel profiler logs for Gemini AI-assisted metric extraction, and log benchmark execution runs while enforcing wattage budget rules.

## The three files I will open
1. `src/services/runs.js`, because it holds the core business rules and validations (such as wattage TDP envelope enforcement and ownership authorization checks) completely decoupled from HTTP or MCP transport layers.
2. `src/data/db.js`, because it implements multi-backend database connectivity supporting both native SQLite persistence (`node:sqlite`) for unit tests and PostgreSQL (`pg.Pool`) for production deployment alongside automated migration execution.
3. `src/routes/auth.js`, because it implements robust two-way authentication supporting scrypt password hashing with per-user random salts, timing-safe comparison, session signing with HMAC-SHA256, and PKCE-secured Google/GitHub OAuth flows with verified email account linking.

## Decisions I can defend
- **Stack**: Node.js with native Express, SQLite (`node:sqlite`) / PostgreSQL (`pg`), and vanilla CSS/JS. Chosen for speed, zero unnecessary framework bloat, native support in Node 22, and explicit control over security primitives.
- **Where the rules live**: Business logic strictly lives in `src/services/` to enforce that HTTP REST routes and MCP tools share identical validation and authorization rules with zero data leakage.
- **Authentication and authorization**: Implemented local scrypt password hashing with `crypto.timingSafeEqual` and OAuth with PKCE and state validation. HttpOnly, SameSite=Lax, Secure session cookies prevent XSS and CSRF.
- **The model, and why that one**: Gemini 2.5 Flash (`src/services/parser.js`) was chosen for its exceptional speed, structured JSON extraction capability, and robust fallback heuristics when rate-limited or offline.
- **What the MCP server exposes, and what it deliberately does not**: Exposes read and write tools (`list_hardware_nodes`, `query_profiling_runs`, `log_benchmark_run`) that route directly through `src/services/`, while denying direct database access or administrative bypassing.
- **The database shape**: Normalized relational schema with `users`, `nodes`, and `runs` tables linked by foreign keys and incremental numbered migrations in `migrations/`.

## How I know it works
- 28 automated acceptance and unit tests in `test/` covering all acceptance criteria (`[AC-1]` through `[AC-15]`, scrypt verification, wrong password 401, OAuth state mismatch, unverified email rejection, and account linking).
- 100% coverage gate on the service layer and 80% overall coverage enforced in CI.
- Manual testing of all four UI states (Loading, Empty, Error, Success) across 380px, 768px, and 1280px viewports.

## What is wrong with it
- Client-side routing in the SPA fallback relies on static HTML shell delivery rather than server-side rendering for initial paint.
- PostgreSQL integration uses a synchronous query execution bridge for compatibility with legacy sync service wrappers.

## The thing in this repository I did not write and cannot explain
- The underlying experimental C++ implementation details of `node:sqlite` (`DatabaseSync`), which relies on SQLite's internal VFS memory management handled by Node core.
