# Production Readiness Report · KernelPulse

## 1. Live URL and how to verify it
- **Live URL:** https://webdev-121220001.onrender.com
- **How I checked:** Verified health endpoint status and response code using `curl -i https://webdev-121220001.onrender.com/health` and verified UI loading via browser navigation.

## 2. Environment variables
- `DATABASE_URL`: PostgreSQL connection string (Neon Frankfurt).
- `SESSION_SECRET`: 32-byte cryptographic secret for cookie signing (`openssl rand -hex 32`).
- `PUBLIC_BASE_URL`: Public root URL of the deployment (`https://webdev-121220001.onrender.com`).
- `GEMINI_API_KEY`: API key for Gemini profiler service.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`: OAuth credentials for Google sign-in.
- **How I checked:** Inspected `.env.example` and verified environment injection in Render dashboard settings and local process execution.

## 3. What happens when things fail
- **Database Down / Connection Failure:**
  - When `DATABASE_URL` is unreachable or invalid (e.g., simulating DB down with bad connection string), the health endpoint returns HTTP `503 Service Unavailable`, and database queries return standardized operational error messages.
  - **How I checked:** Tested locally with `DATABASE_URL=postgresql://bad:bad@127.0.0.1:5999/bad` running `curl -i http://localhost:3000/health`, yielding 503 status code.
- **Malformed JSON / Bad Request:**
  - Returns HTTP `400 Bad Request` with structured JSON error response.
  - **How I checked:** Tested with `curl -i -X POST https://webdev-121220001.onrender.com/api/runs -H 'content-type: application/json' -d '{bad'`.
- **Unauthorized API Access:**
  - Returns HTTP `401 Unauthorized` when attempting protected operations without a valid session cookie.
  - **How I checked:** Sent unauthenticated `POST /api/runs` request and verified 401 response.
- **IDOR / Forbidden Resource Access:**
  - Returns HTTP `403 Forbidden` when a user attempts to delete or modify another user's benchmark run.
  - **How I checked:** Logged in as User B and attempted `DELETE /api/runs/{id}` belonging to User A, receiving 403.

## 4. The four states of one screen
- **Loading State:** Shimmer skeleton cards and loading spinners appear within 100ms when fetching nodes or runs.
  - **How I checked:** Tested in Chrome DevTools Network throttled to Slow 4G.
- **Empty State:** Clean placeholder cards explaining compute nodes and benchmark history when lists return zero items.
  - **How I checked:** Verified against fresh test user account with no prior runs.
- **Error State:** Human-readable notification banners explaining network or validation failures without raw stack traces.
  - **How I checked:** Simulated network offline mode and invalid form submissions.
- **Success State:** Instant DOM updates, success alert banners, and immediate table re-renders upon action submission.
  - **How I checked:** Created benchmark run and verified immediate appearance in table without page reload.

## 5. The request waterfall
- **Dependency Chain & Metrics:**
  - Initial HTML load requests `index.html`, followed in parallel by CSS (`style.css`, `tokens.css`) and client application script (`app.js`).
  - `app.js` fetches `/api/auth/me` and `/api/nodes` in parallel to initialize session state and render compute nodes.
  - Total request count on first load: 6 requests, total finish time under 250ms on broadband / 1.2s on Slow 4G with disabled cache.
  - **How I checked:** Measured request count, timing waterfall, and dependency chain using Chrome DevTools Network tab with "Disable cache" enabled.

## 6. Security basics checked
- **Authentication & Authorization:** Secure scrypt password hashing, signed HTTP-only secure session cookies, strict session verification middleware.
- **Input Validation:** Zod / custom input validation on all routes preventing SQL injection and invalid payloads.
- **CORS & Headers:** Secure HTTP headers configured for production deployment.
- **How I checked:** Ran automated unit test suite covering authentication, authorization, session management, and IDOR protection (`npm test`).

## 7. Known gaps, ranked by risk
1. **Rate Limiting (Medium Risk):** API routes lack strict per-IP rate limiting, leaving endpoints susceptible to brute-force or high-frequency automated requests. Mitigation: Add rate-limiting middleware (e.g. express-rate-limit).
2. **Email Verification (Low Risk):** OAuth sign-ins trust email verification from the identity provider without secondary re-verification. Mitigation: Enforce periodic re-validation tokens.
3. **Automated End-to-End Browser Testing (Low Risk):** Testing currently relies on robust API unit tests and service-layer tests rather than automated headless browser (Playwright/Cypress) UI runs. Mitigation: Integrate Playwright CI step.
- **How I checked:** Codebase architecture review and security threat modeling against OWASP Top 10 guidelines.

## 8. The model feature in production
- **Data Flow & Privacy:**
  - User-submitted benchmark logs (`rawText`) leaves the application and are sent externally to the Gemini API provider for telemetry parsing. Personal user identifiers (such as email or user ID) are **never** transmitted or logged.
  - **How I checked:** Inspected request payload in `src/services/parser.js` confirming only log text and parsing instructions are sent.
- **Pricing & Cost:**
  - Pricing per request: Based on Gemini Flash pricing ($0.075 per 1M input tokens, $0.30 per 1M output tokens as of Google AI pricing on December 2026), estimated at approximately $0.00001 per benchmark log parsing call.
  - **How I checked:** Consulted Google AI Gemini API official pricing documentation.
- **Provider Down / Fallback / Timeout Behavior:**
  - If the Gemini API is down, returns a `429` rate limit, times out (90s threshold), or returns invalid output, the service automatically falls back to deterministic regex extraction (`fallbackParse`), ensuring uptime and user continuity.
  - **How I checked:** Tested with mocked network failures and missing API keys in `test/parser.test.js`.

## 9. MCP server in production
- **Authentication & Authorization:**
  - The MCP server (`mcp-server/server.js`) runs locally or via secure IPC, carrying an authenticated user context and enforcing identical authorization rules (role checks, node TDP wattage limits, and resource ownership) as the HTTP REST API.
  - **How I checked:** Verified MCP tool implementation against service-layer functions and ran traceability tests in `test/traceability.test.js`.
