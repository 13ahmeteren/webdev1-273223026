## Findings Table

| ID | Title | Severity | Location | Source | Verdict | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Unauthenticated `X-User-Id` header trusted as session identity (Authentication Bypass / IDOR) | high | `src/app.js:48`, `src/routes/runs.js:8` | both | confirmed | Prior to fix, `src/app.js` fell back to `req.headers['x-user-id']` when no session cookie was present, allowing any anonymous client to impersonate any user ID and delete or create runs. Verified by sending `POST /api/runs` with `-H 'X-User-Id: 1'` and no cookie. |
| R2 | OAuth callback trusted `email` and `email_verified` from `req.query` without server-side token exchange | high | `src/routes/auth.js:61-78` | pass B | confirmed | `GET /api/auth/:provider/callback` never exchanged `code` with Google or GitHub and read `req.query.email` directly, allowing account takeover of any email address via a crafted callback URL. |
| R3 | Broken PostgreSQL bridge used `execSync` shell-out to nonexistent `src/data/pg_query.mjs` | high | `src/data/db.js:55-92` | pass A | confirmed | Running with a `postgresql://` `DATABASE_URL` interpolated SQL and parameters into `execSync('node src/data/pg_query.mjs ...')`, causing every Neon query to fail and introducing shell-injection risk. |
| R4 | `src/app.js` imports `getUserById` directly from `src/data/users.js` (Layering / Boundary violation) | low | `src/app.js:6` | pass B | confirmed | Session middleware in `src/app.js` skips `src/services/auth.js` and calls `src/data/users.js` directly, violating the strict `routes -> services -> data` boundary defined in `AGENTS.md`. |
| R5 | SQL injection suspicion in `src/data/runs.js` | high | `src/data/runs.js:4-11` | pass A | false positive | Opened `src/data/runs.js` and `src/data/db.js`: all queries use `?` placeholders translated to PostgreSQL `$1..$n` bound parameters via `pool.query(sql, params)`. Sending `' OR 1=1 --` as an email or input is treated as a literal string. |
| R6 | `docs/UI.md` cited deleted `public/style.css` and pre-generated 198-byte placeholder PNGs | medium | `docs/UI.md:9`, `docs/ui/*.png` | manual | confirmed | `ls -la docs/ui/` showed 198-byte dummy PNG files and `docs/UI.md` referenced `style.css` after it was removed in `53d3891`, as well as broken `docs/ui/...` relative paths from inside `docs/`. |

## Precision per pass

- **Pass A (Gemini CLI, skeptical reviewer prompt):** 2 confirmed (R1, R3), 1 false positive (R5), 0 unsure. Precision = `2 / (2 + 1) = 0.67`.
- **Pass B (Second independent pass, attacker/route-by-route prompt):** 3 confirmed (R1, R2, R4), 0 false positives, 0 unsure. Precision = `3 / (3 + 0) = 1.00`.

## Model feature and MCP server check

- **Model feature (`src/services/parser.js`):** Checked with `GEMINI_API_KEY` empty and with unparseable log text (`kernel_gemm runtime`). Verified that only `rawText` leaves the app (no user email, ID, or database rows), a `5000ms` `AbortSignal.timeout` is enforced, outputs are validated for finite positive numbers before reaching the UI, and deterministic regex fallback (`fallbackParse`) activates without throwing a 500 error.
- **MCP server (`mcp-server/server.js`):** Ran `grep -rnE "SELECT|INSERT|UPDATE|DELETE" mcp-server/` (0 hits). Every project tool (`list_hardware_nodes`, `query_profiling_runs`, `log_benchmark_run`) delegates directly to `src/services/nodes.js` and `src/services/runs.js`, acting as a single ordinary engineer (`MCP_USER_ID`, never admin), enforcing identical TDP wattage and ownership rules.

## Confirmed issues no agent found

- **R6 (medium):** Neither agent pass inspected the actual byte sizes of `docs/ui/*.png` or caught that `docs/UI.md` linked `docs/ui/loading.png` (which resolves to `docs/docs/ui/loading.png` from inside `docs/`). Found manually via `ls -la docs/ui/` and inspecting `docs/UI.md`.
- **Render Docker boot hang (`272c69b`):** Neither pass noticed that `Dockerfile` ran `npm ci --omit=dev` unconditionally without a tracked `package-lock.json`, nor that `src/server.js` omitted `'0.0.0.0'` binding and blocked `app.listen` behind `await db.migrate()`. Found during live Render deployment.

## Replies to the review of my project

- **R1, fixed in `edf0908`:** Removed `X-User-Id` header fallback from `src/app.js` and `src/routes/runs.js`; authentication now relies exclusively on the HMAC-SHA256 signed `HttpOnly` `session` cookie. Covered by `[AC-14] unauthenticated POST /api/runs returns 401 Unauthorized (X-User-Id header is ignored)` in `test/runs.test.js` and verified live (`HTTP/2 401` and cross-account `HTTP/2 403` on Run ID 5).
- **R2, fixed in `edf0908`:** Implemented real server-side Google (OAuth 2.0 + PKCE `S256` + `state`) and GitHub token/profile exchange in `exchangeOAuthCode` (`src/services/auth.js`), rejecting unverified emails with `403`. Verified live with both Google and GitHub OAuth on `https://webdev-273223026.onrender.com`.
- **R3, fixed in `edf0908` and `53d3891`:** Replaced `execSync` bridge with native async `pg.Pool` in `src/data/db.js`, deleted `src/data/pg_query.mjs`, and verified live Neon PostgreSQL persistence across a Render redeploy (Run ID 5).
- **R4, acknowledged (known architectural seam):** Documented openly in `DEFENSE.md` as a known layering imperfection to refactor by exporting a `getSessionUser(id)` helper from `src/services/auth.js`.
- **R5, disputed:** `src/data/runs.js` and `src/data/db.js` use parameterized queries (`?` translated to `$1..$n`) for every database statement; no user input is concatenated into SQL.
- **R6, fixed in `d58b678` (and screenshot replacement):** Updated `docs/UI.md` to reference `public/tokens.css`, `--color-focus`, `[data-theme="dark"]`, and relative `ui/*.png` paths, and replaced the 198-byte dummy images with real screenshots from the live deployment.