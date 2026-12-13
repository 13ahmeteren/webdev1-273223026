# Readiness report: KernelPulse

## 1. Live URL and how to verify it

- **Live URL:** https://webdev-273223026.onrender.com
- **Health endpoint:** `GET https://webdev-273223026.onrender.com/health` returns `HTTP/2 200` with `{"status":"ok","db":"ok"}`.
- **Web UI:** Opening `https://webdev-273223026.onrender.com` serves the HTML shell (`<title>KernelPulse — Hardware & CUDA Benchmark Lab</title>`) over HTTPS with a valid certificate. Visitors opening `/nodes` without a session cookie receive a `302` redirect to `/login`.
- **Persistence across redeploy:** Benchmark run ID `5` (`node_id: 1`, `runtime_ms: 120`, `wattage: 80`, created `2026-12-13T13:20:30.508Z`) remained present in `GET /api/runs` after triggering **Manual Deploy -> Deploy latest commit** on Render, confirming records persist in Neon PostgreSQL rather than container storage.

How I checked: ran `curl -s -i --max-time 90 https://webdev-273223026.onrender.com/health` (returned `HTTP/2 200` and `{"status":"ok","db":"ok"}`), signed in via local registration, Google OAuth, and GitHub OAuth in the browser, created run ID `5` via `POST /api/runs`, ran Render Manual Deploy, and queried `GET /api/runs` with the saved cookie jar to confirm run ID `5` was still returned.

## 2. Environment variables

| Name | What it is for | Where the value comes from | Secret |
| --- | --- | --- | --- |
| `PORT` | TCP port Express binds on `0.0.0.0` (defaults to `3000` locally) | Set automatically by Render (`10000`) | no |
| `DATABASE_URL` | PostgreSQL connection string for Neon (or `:memory:` / SQLite path in tests) | Neon Console -> Connect (rotated credential) | yes |
| `SESSION_SECRET` | HMAC-SHA256 signing key for the `session` cookie | Generated once with `openssl rand -hex 32` | yes |
| `PUBLIC_BASE_URL` | Base HTTPS origin used to construct OAuth redirect URIs (`https://webdev-273223026.onrender.com`) | Render service URL (no trailing slash) | no |
| `GEMINI_API_KEY` | Optional API key for Gemini 2.5 Flash profiler log extraction; app falls back to regex parser if unset | Google AI Studio | yes |
| `GOOGLE_CLIENT_ID` | OAuth 2.0 client ID for Sign in with Google | Google Cloud Console -> APIs & Services -> Credentials | no |
| `GOOGLE_CLIENT_SECRET` | OAuth 2.0 client secret for server-side token exchange | Google Cloud Console -> APIs & Services -> Credentials | yes |
| `GITHUB_CLIENT_ID` | OAuth App client ID for Sign in with GitHub | GitHub -> Settings -> Developer settings -> OAuth Apps | no |
| `GITHUB_CLIENT_SECRET` | OAuth App client secret for server-side token exchange | GitHub -> Settings -> Developer settings -> OAuth Apps | yes |

How I checked: ran `SESSION_SECRET= npm start` in Codespaces and confirmed immediate exit with `missing SESSION_SECRET: see .env.example`; verified all variables match `.env.example` and Render's Environment tab; verified `git ls-files .env` returns empty.

## 3. What happens when things fail

| What fails | What the user sees | What the app does |
| --- | --- | --- |
| Database unreachable or bad credentials | `/health` returns `503 Service Unavailable` with `{"status":"error","db":"down"}`; UI shows a readable error banner with a retry button | `src/data/db.js` attaches `pool.on('error', ...)` so dropped connections log without crashing the Node process |
| Missing page / unknown API route | `404 Not Found` with `{"error":"Not found"}` (no stack trace) | Express catch-all 404 handler in `src/app.js` |
| Malformed JSON body on write route | `400 Bad Request` with `{"error":"That request body is not valid JSON."}` | Global Express error handler in `src/app.js` logs the `SyntaxError` stack trace to server stderr only |
| Unauthenticated write (`POST /api/runs`) | `401 Unauthorized` with `{"error":"Please sign in to continue."}` | `requireAuth` in `src/routes/runs.js` checks `req.user` populated solely from the signed `session` cookie |
| Cross-account delete (`DELETE /api/runs/:id`) | `403 Forbidden` with `{"error":"You can only delete your own benchmark runs."}` | Ownership check in `src/services/runs.js` (`deleteRun`) throws `ForbiddenError` |
| Free Render service asleep (>15 min idle) | Initial browser load waits up to ~50s while container cold-starts | Render spins up the Docker container on demand, binds `0.0.0.0:10000`, and runs idempotent migrations |
| Bad deploy rollback | Previous heading restored on `/nodes` in `[INSERT_ROLLBACK_SECONDS]`s | Render **Events -> Rollback** redeploys the prior built image; verified **Auto-Deploy** remained set to **After CI Checks Pass** |

How I checked:
- DB down: ran the Docker container against an invalid PostgreSQL credential/endpoint and executed `curl -s -i http://localhost:3000/health` (`HTTP/1.1 503 Service Unavailable`, `{"status":"error","db":"down"}`).
- Unknown route and malformed JSON: ran `curl -s -i http://localhost:3000/no-such-page` (`404 {"error":"Not found"}`) and `curl -s -i -X POST https://webdev-273223026.onrender.com/api/runs -H 'Content-Type: application/json' -d '{bad'` (`HTTP/2 400`, `{"error":"That request body is not valid JSON."}` with stack trace logged only to stderr).
- Unauthenticated and cross-account writes: sent unauthenticated `POST /api/runs` (`HTTP/2 401`); registered `u1_1797168029@example.test` (created run ID `5`) and `u2_1797168029@example.test`, then sent `DELETE /api/runs/5` with User 2's cookie (`HTTP/2 403`, `{"error":"You can only delete your own benchmark runs."}`).
- Rollback: pushed commit `1897fcb` (temporary `(v2)` heading in `public/app.js`), rolled back in Render Events (`[INSERT_ROLLBACK_SECONDS]`s), and reverted `main` in commit `6a4c170`.

## 4. Four states of one screen

Screen checked: **Benchmark Runs & Profiler Parser (`/runs/new`)**.

- **Loading:** Initial shell renders `Loading KernelPulse...` with an animated CSS spinner immediately, and `/runs/new` renders fixed-height (`min-height: 132px`) pulsing skeleton cards (`skeleton-card`) before `/api/nodes` and `/api/runs` finish.
- **Empty:** For a newly registered account with zero runs, the Recorded Benchmark Runs section renders an empty-state card titled `No benchmark runs logged yet` explaining what the list shows and directing the user to submit the form above.
- **Error:** When a network request fails (e.g., going offline after page load and clicking Retry or submitting) or validation fails (e.g., wattage exceeding node TDP), `public/app.js` renders a readable red `.banner-error` sentence with a retry control and never shows raw JSON or stack traces.
- **Success:** Submitting a valid benchmark run appends the new run card to the grid immediately without reloading the page and displays a green `.banner-ok` confirmation showing the created run ID, runtime, and wattage.

How I checked: opened `https://webdev-273223026.onrender.com/runs/new` in Chrome DevTools with **Slow 4G** throttling for Loading, signed into a fresh account for Empty, triggered API/network failure for Error, and logged a valid run for Success; screenshots are saved in `docs/ui/` and linked in `docs/UI.md`.

## 5. Request waterfall

Measured on authenticated `GET https://webdev-273223026.onrender.com/runs/new` in Chrome DevTools **Network** tab with **Disable cache** enabled and **No throttling**:

- **Application requests (6 total, 9.1 kB transferred):**
  1. `GET /runs/new` (`document`, `200`, `0.8 kB`, `75 ms`)
  2. `GET /tokens.css` (`stylesheet`, `200`, `2.1 kB`, `90 ms`) and `GET /app.js` (`script`, `200`, `5.1 kB`, `98 ms`) — start in parallel after HTML parsing
  3. `GET /api/auth/me` (`fetch`, `200`, `0.3 kB`, `76 ms`) — starts after `app.js` executes to hydrate session state
  4. `GET /api/nodes` (`fetch`, `200`, `0.5 kB`, `108 ms`) and `GET /api/runs` (`fetch`, `200`, `0.3 kB`, `75 ms`) — start in parallel via `Promise.all` only after `/api/auth/me` resolves
- **Timing summary:** `DOMContentLoaded: 202 ms`, `Load: 208 ms`, `Finish: 388 ms` (DevTools showed 22 total requests / 1.1 MB because 16 extra scripts and fonts were injected by local browser extensions; only the 6 requests above belong to KernelPulse).

How I checked: opened Chrome DevTools -> Network -> checked **Disable cache** -> reloaded `https://webdev-273223026.onrender.com/runs/new` while signed in and inspected the Initiator column and timing bar.

## 6. Security basics checked

- **Secrets scan:** Searched all tracked files and full git history for leaked credentials; removed unused `neon.ts` in commit `53d3891`, verified `.env` is gitignored (`git ls-files .env` is empty), and rotated the Neon database password and API key after initial setup.
- **HTTPS everywhere:** Render enforces TLS at `https://webdev-273223026.onrender.com` with `app.set('trust proxy', 1)` enabled.
- **Authentication & authorization separation:** All write endpoints (`POST /api/runs`, `DELETE /api/runs/:id`, `POST /api/runs/parse`) reject unauthenticated callers with `401` (`requireAuth` in `src/routes/runs.js`), while resource ownership is enforced separately in `src/services/runs.js` (`deleteRun` returns `403` when `run.user_id !== userId`). Legacy `X-User-Id` header trust was removed.
- **Passwords & OAuth:** Local passwords use per-user 16-byte random salts with `crypto.scryptSync(..., 64)` and `crypto.timingSafeEqual` (`src/services/auth.js`). Google OAuth uses `state` (stops login CSRF) and PKCE `S256` (stops authorization code interception); GitHub OAuth validates `state` and checks `primary && verified` emails; unverified emails are rejected with `403` before account linking.
- **Session cookie flags (`src/routes/auth.js`):**
  - `HttpOnly`: blocks client-side JavaScript (`document.cookie`) from reading the session token if XSS occurs.
  - `SameSite=Lax`: blocks cross-site POST/DELETE requests from attaching the cookie, mitigating CSRF while allowing top-level OAuth GET redirects.
  - `Secure` (enabled when `NODE_ENV=production`): restricts cookie transmission strictly to HTTPS connections.
  - `Path=/` and `Max-Age=604800`: scopes the cookie to the application with a 7-day expiry, cleared with `Max-Age=0` on logout.

How I checked: ran `git log -p | grep -i -E "(secret|password|token|api_key|npg_|napi_)"`, verified live `401` and `403` responses with `curl`, verified GitHub and Google OAuth sign-in on `https://webdev-273223026.onrender.com`, and ran `npm run coverage` (27/27 tests passing; 100% lines/branches/functions on `src/services/**`, 88.10% lines on `src/**`).

## 7. Known gaps, ranked by risk

1. **No rate limiting on `/api/auth/login`, `/api/auth/register`, or `/api/runs/parse` (High risk):** An attacker can brute-force local passwords or exhaust the Gemini free-tier quota without throttling. Next step: add per-IP and per-account sliding-window rate limits (e.g., 10 failed logins per 15 minutes) with automated tests.
2. **Cold-start latency on Render Free + Neon scale-to-zero (Medium risk):** After 15 minutes of inactivity Render stops the container (~50s wake-up), and Neon suspends idle compute (~1–3s wake-up), degrading first-request UX. Next step: document pre-warming before demos and keep explicit loading/thinking indicators; upgrade to an always-on tier if moved to real production traffic.
3. **No server-side session revocation list (Medium risk):** Sessions are stateless HMAC-signed cookies valid for 7 days; clearing the cookie logs out the current browser, but a copied cookie stays valid until expiry or `SESSION_SECRET` rotation. Next step: store session IDs in a `sessions` table in PostgreSQL with explicit revocation on logout/password reset.
4. **No automated end-to-end browser tests in CI (Low risk):** CI verifies 27 unit/API tests and Docker builds, but UI layout, keyboard focus, and DOM error states are checked manually. Next step: add a Playwright smoke test covering `/login`, `/nodes`, and `/runs/new`.

How I checked: audited `src/routes/`, `src/services/auth.js`, `src/app.js`, and Render/Neon free-tier runtime behavior during deployment drills on 2026-12-13.

## 8. Model feature

- **Model & architecture:** `gemini-2.5-flash`, invoked exclusively from `src/services/parser.js` (outside the Express HTTP layer) with `AbortSignal.timeout(5000)`.
- **What leaves the app:** Only the raw profiler log snippet pasted into the `Raw profiler output` textarea and the static extraction prompt are sent to `generativelanguage.googleapis.com`. No user email, user ID, password hash, session cookie, or database records leave the application.
- **Cost per request (list price checked 2026-12-13):** At Google's Gemini 2.5 Flash standard paid API list price of **$0.30 / 1M input tokens** and **$2.50 / 1M output tokens** (`ai.google.dev/gemini-api/docs/pricing`), a typical ~250-input-token log snippet returning ~40 output tokens costs `(250 / 1,000,000) * $0.30 + (40 / 1,000,000) * $2.50 = $0.000075 + $0.000100 = $0.000175` (~$0.0002, or 0.02 cents per call; $0 under free-tier quota).
- **When the provider is down, slow, rate-limited (`429`), or key is missing:** `parseProfilerOutput` catches non-OK/network/timeout errors and executes `fallbackParse` (deterministic regex extraction). Extracted numbers are validated to be finite and strictly positive before reaching the UI. On the live screen, unparseable input or fallback shows a yellow warning banner (`Model extraction failed...` or `Fallback rule suggestion (verify before saving)`) while keeping the manual runtime and wattage fields usable.

How I checked: inspected `src/services/parser.js`, ran `test/parser.test.js` with injected fake clients (429, network throw, malformed JSON, negative values, missing API key), and tested live log extraction on `https://webdev-273223026.onrender.com/runs/new` capturing both the thinking spinner and extraction-failure banner.

## 9. MCP

- **Exposed tools (`mcp-server/server.js`):** `list_hardware_nodes`, `query_profiling_runs`, and `log_benchmark_run` (plus Exercise 1's `find_lecture` and `list_lectures`). Every project tool calls functions imported directly from `src/services/nodes.js` and `src/services/runs.js`—zero SQL exists in `mcp-server/`.
- **Who may call them & permissions:** The server runs locally over stdio (not exposed publicly over HTTP) and acts as one ordinary engineer identified by `process.env.MCP_USER_ID` (defaulting to `1`, with `role: 'engineer'`). That identity grants listing active hardware nodes, viewing only that user's own runs, and logging runs constrained by the node's `max_watts` TDP limit—never admin access or access to another user's runs.
- **Why it is not publicly deployed:** MCP stdio is designed for local agent/IDE subprocesses; exposing an unauthenticated HTTP MCP endpoint without full OAuth token introspection would create an unnecessary attack surface.

How I checked: ran `node mcp-server/check.mjs -- npm run --silent mcp` (`12/12 checks passed`), verified `grep -rnE "SELECT|INSERT|UPDATE|DELETE" mcp-server/` returns zero matches, and ran `node checks/ex3.mjs` (`18/18 checks passed`).
