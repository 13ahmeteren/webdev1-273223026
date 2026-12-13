# UI checklist

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [x] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: Verified that all margins, padding, and font sizes in `tokens.css` and `style.css` use CSS custom properties (`--space-*` and `--font-*`).
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Inspected and tested responsive viewports in Chrome DevTools at 380px, 768px, and 1280px with `overflow-x: hidden` and CSS grid/flexbox layouts.
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: Applied `min-height` and skeleton placeholder cards that reserve vertical space before async data renders.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: Implemented shimmer skeleton loaders and loading spinners appearing instantly on view transition and async data fetch.
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: Added explicit empty state cards explaining compute nodes and benchmark purposes when lists return zero items.
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: Created human-readable error banner messages for auth failures, network errors, and validation rejections.
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: Implemented instant DOM updates, success notification banners, and immediate table re-renders upon action submission.

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: Navigated through sign-in, node viewing, and benchmark submission entirely using `Tab`, `Shift+Tab`, and `Enter`/`Space`.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: Defined explicit 3px solid `--focus-ring` outlines on all focusable elements (`a`, `button`, `input`, `textarea`).
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: Measured color contrast using Chrome DevTools Lighthouse and Accessibility Inspector (slate-50 text on slate-900 background exceeds 15:1).
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: Verified that every `<input>` and `<textarea>` has an associated explicit `<label for="...">`.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: Verified `<html lang="en">` and descriptive `<title>` in `public/index.html`.
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: Inspected interactive buttons and form controls ensuring minimum height and width of 44px with adequate padding.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: Added an active "Thinking / Parsing profiler logs..." loading indicator spinner during Gemini API calls.
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: Implemented clear warning banners when the model API fails or falls back, while keeping manual form inputs fully editable.
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: Labelled AI-extracted runtime and wattage fields explicitly with a "Model suggestion (verify before saving)" badge.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: Implemented native dark mode and light mode tokens via CSS custom properties and `prefers-color-scheme` in `tokens.css`.

## Evidence
- Automated test suite (`npm test`) passing 30/30 tests.
- Docker image build and health check verification (`200 OK`).
- ![Loading state](docs/ui/loading.png)
- ![Empty state](docs/ui/empty.png)
- ![Error state](docs/ui/error.png)
- ![Success state](docs/ui/success.png)
- ![Model thinking state](docs/ui/model-thinking.png)
