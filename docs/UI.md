# UI checklist

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [x] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: Inspected `public/tokens.css` confirming all layout gaps, padding, typography, and radii use `--space-1`..`--space-6`, `--text-sm`..`--text-xl`, `--font-sans`/`--font-mono`, and `--radius-sm`/`--radius-md`.
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Tested `/login`, `/nodes`, and `/runs/new` in Chrome DevTools responsive mode at 380px, 768px, and 1280px; CSS grids use `minmax(min(100%, 280px), 1fr)` with zero horizontal overflow.
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: Verified `.node-card`, `.run-card`, and `.skeleton-card` in `public/tokens.css` share `min-height: 132px`, preventing vertical layout shift when API data replaces skeletons.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: Reloaded `/runs/new` on Slow 4G; `public/index.html` immediately displays `Loading KernelPulse...` with a spinner, followed by pulsing skeleton cards before `/api/nodes` and `/api/runs` resolve (`ui/loading.png`).
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: Opened `/runs/new` with a fresh test account and verified the card displays `No benchmark runs logged yet` with guidance to submit the form above (`ui/empty.png`).
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: Verified `apiFetch` in `public/app.js` maps network failures and HTTP errors into readable `.banner-error` sentences (e.g., `Could not reach KernelPulse right now...` and TDP violation messages) with a Retry button (`ui/error.png`).
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: Logged a valid run on `/runs/new` and confirmed the new run card and green `.banner-ok` confirmation rendered immediately in the DOM without a page reload (`ui/success.png`).

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: Completed sign-in on `/login`, navigated to `/runs/new`, submitted a benchmark run, and activated **Sign out** using only `Tab`, `Shift+Tab`, `Enter`, and `Space`.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: Inspected `public/tokens.css` (`:focus-visible { outline: 3px solid var(--color-focus); outline-offset: 2px; }`) and tabbed through navigation links, inputs, and buttons to confirm clear focus rings in both themes.
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: Checked foreground/background token pairs in Chrome DevTools Accessibility Inspector (light: `#0f172a` on `#ffffff` = 17.9:1, `#475569` on `#ffffff` = 7.6:1; dark: `#f8fafc` on `#111827` = 17.1:1, `#cbd5e1` on `#111827` = 11.7:1).
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: Verified every `<input>`, `<select>`, and `<textarea>` in `public/app.js` has an explicit `<label for="...">` matching its element `id`.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: Verified `<html lang="en">` and `<title>KernelPulse — Hardware &amp; CUDA Benchmark Lab</title>` in `public/index.html` and confirmed via `node checks/ex4.mjs`.
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: Verified `.brand`, `.nav-link`, `.btn`, `input`, `select`, and `textarea` in `public/tokens.css` enforce `min-height: 44px` (and `min-width: 44px` on buttons/links) in DevTools computed styles.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: Clicked **Extract metrics with Gemini** on Slow 4G and confirmed the button disabled immediately while rendering the spinner banner `Thinking — parsing profiler log (a sleeping free server may take up to 50 seconds)...` (`ui/model-thinking.png`).
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: Submitted unparseable log text (`kernel_gemm runtime`) and confirmed the yellow warning banner (`Model extraction failed: Could not extract positive runtime (ms) and power (W)... You can still enter runtime and wattage manually below.`) appeared while manual inputs remained editable (`ui/model-fallback.png`).
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: Verified `public/app.js` prefixes AI and fallback outputs with `Model suggestion (verify before saving):` or `Fallback rule suggestion (verify before saving):` and does not write to the database until the user submits the form.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: Implemented light and dark themes via CSS custom properties (`:root` and `[data-theme="dark"]`) in `public/tokens.css` with a header toggle persisted to `localStorage` (`kp_theme`) so engineers viewing profiler telemetry in low-light environments can switch themes while keeping >= 4.5:1 contrast.

## Evidence

- Live deployment verified on `https://webdev-273223026.onrender.com` (`GET /health` -> `200`, `npm test` -> 27/27 passing, `npm run coverage` -> 100% services / 88.10% overall).
- ![Loading state](ui/loading.png)
- ![Empty state](ui/empty.png)
- ![Error state](ui/error.png)
- ![Success state](ui/success.png)
- ![Model thinking state](ui/model-thinking.png)
- ![Model failure and fallback state](ui/model-fallback.png)
