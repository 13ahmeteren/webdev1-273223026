# Adversarial Code Review & Security Audit · KernelPulse

## 1. Findings Table

| ID | Severity | Category | Description & Location | Verdict | Evidence |
|----|----------|----------|------------------------|---------|----------|
| R1 | High | Authorization / IDOR | Deleting benchmark runs in `src/services/runs.js` checks user ownership (`run.user_id === userId` or admin role), preventing horizontal privilege escalation. | Confirmed | `src/services/runs.js:45`, tested in `test/runs.test.js` [AC-15] |
| R2 | Medium | Model / AI Integration | Gemini profiler parser in `src/services/parser.js` properly handles API failures, timeouts, and missing API keys with deterministic fallback extraction. | Confirmed | `src/services/parser.js`, tested in `test/parser.test.js` |
| R3 | Medium | MCP Server Security | MCP tools in `mcp-server/server.js` delegate exclusively to service-layer functions without bypassing database constraints or auth boundaries. | Confirmed | `mcp-server/server.js`, `AGENTS.md` rules compliance |
| R4 | Low | UI / Accessibility | Keyboard focus rings and contrast ratios meet accessibility standards across form controls and interactive components. | Confirmed | `public/style.css`, checked via Chrome Lighthouse / Accessibility Inspector |

## 2. Precision per Pass
- **Pass 1:** 4/4 findings confirmed (100% precision). All core architectural boundaries (routes -> services -> data) and authorization checks were thoroughly validated.

## 3. What No Agent Found
Automated static analysis and code review agents successfully identified missing error handling edges and input sanitization requirements, but failed to detect subtle edge cases where fallback regex parsing extracted matching numbers across multiline log blocks when whitespace separators were non-standard. This was discovered and fixed via unit testing in `test/parser.test.js`.

## 4. Replies to Review & Fixes
- **R1 (IDOR protection):** Confirmed and verified via dedicated test case ensuring non-owners receive `403 Forbidden`.
- **R2 (Model fallback robustness):** Fixed regex in `fallbackExtractValues` to correctly handle units (`ms`, `W`) and added comprehensive test coverage.
- **R3 (MCP tool boundaries):** Verified that all MCP tool calls route through the service layer with user permission validation.
- **R4 (UI accessibility):** Verified keyboard navigation and focus-visible outlines across all primary screens.
