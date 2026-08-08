# Bug Report

Stabilization milestone. All bugs below were observed in real-world usage patterns and fixed
with a regression test. No features, no new ATS platforms, no refactors/rewrites were introduced.

Scope: engine recovery, resume upload, DOM stability, button detection, per-run reporting.

## Fixed

### BUG-1 — Step failure aborted the whole run, losing progress
- **Where**: `src/core/autofill-engine.ts` (`loop` → `runStep`).
- **Behavior**: an exception raised while filling a step (layout/detection/apply errors) bubbled
  out of `start()`, set status to `error`, and dropped the fields already filled in earlier steps.
- **Fix**: `runStep()` is now wrapped in a try/catch in the loop. On error the engine logs the
  failure, records a warning in the run report, and pauses at `review` — no progress is lost and
  the user can inspect or continue.
- **Regression test**: `autofill-engine.test.ts` → "pauses at review instead of aborting when a
  step throws" (asserts status `review` and the `Step 1 failed` warning in the run report).

### BUG-2 — A single failing field aborted the entire step
- **Where**: `src/core/field-mapper.ts` (`fillOne`, `fillStep`).
- **Behavior**: one control that threw (e.g., during value apply or event dispatch) aborted
  `fillStep`, so the whole step produced no report and later fields were never filled.
- **Fix**: `fillOne` now wraps the apply/verify phase in try/catch and `fillStep` wraps each
  `fillOne` call in its own try/catch. A failing field is marked `status: 'error'` with a note
  and the remaining fields still get filled; the step report counts it under `errors`.
- **Regression test**: `autofill-engine.test.ts` → "marks a failing field as error and continues
  with the rest" (failing email = `error`, firstName still `filled`, `report.errors >= 1`).

### BUG-3 — Resume upload had no verification, no retry, no manual fallback
- **Where**: `src/core/field-mapper.ts` (`uploadResumeVerified`), `src/core/autofill-engine.ts`
  (resume block in `runStep`).
- **Behavior**: the resume file was set on the input exactly once and only checked for
  `files.length > 0`; a wrong/empty file silently "succeeded". If the form had no upload input
  the failure was invisible.
- **Fix**:
  - New `uploadResumeVerified(scope, resume, attempts = 2)` retries the upload and verifies
    filename and byte size after each attempt.
  - The engine now warns (and records a run-report warning) when auto-upload fails.
  - The run report exposes `resumeUpload: 'uploaded' | 'manual' | 'none'` so a manual attach can
    be detected. `verifyValue` for file inputs was hardened to match name + size too.
- **Regression tests**: `field-mapper.test.ts` → "returns false when the uploaded file does not
  verify"; `autofill-engine.test.ts` → "reports uploaded resume in the run report" and "reports
  manual resume when the form has no upload input".

### BUG-4 — `waitForControl` polled the DOM on a fixed interval
- **Where**: `src/core/dom-scanner.ts` (`waitForControl`).
- **Behavior**: `setInterval` polling every 150 ms is janky, wastes CPU, and can miss a control
  that appears and disappears between polls (real-world DOM instability after clicking Apply).
- **Fix**: rewritten around `MutationObserver` (existing `waitForMutation` pattern) with an
  initial synchronous check and a timeout; the observer is disconnected on resolve or timeout.
- **Regression tests**: `dom-scanner.test.ts` → "waitForControl resolves when controls appear"
  and "waitForControl returns null on timeout".

### BUG-5 — Button detection missed common final/next labels and generic submit buttons
- **Where**: `src/core/autofill-engine.ts` (`classifyButton`, `chooseAction`).
- **Behavior**: "Finish", bare "Apply", "Done" were not recognized as submit; "Save and
  Continue", "Continue to …" were not recognized as next; a visible generic
  `button[type="submit"]` with unclassifiable text was ignored.
- **Fix**: expanded submit/next patterns and added a fallback that treats the first visible
  primary submit control (`button[type="submit"]`, `input[type="submit"]`) as the submit action
  when nothing else classifies.
- **Regression tests**: `autofill-engine.test.ts` → "recognizes finish, apply, save and continue"
  and "treats a generic primary submit button as submit".

### BUG-6 — `chooseAction` missed buttons outside the form container
- **Where**: `src/core/autofill-engine.ts` (`chooseAction`).
- **Behavior**: when the submit/next button lived outside the form (sticky footer, modal chrome),
  the scope-only `querySelectorAll` never found it and the step errored out.
- **Fix**: `chooseAction` now searches the scope first, then falls back to the scope's
  `ownerDocument`, de-duplicating elements. Scope-first priority keeps unrelated page buttons
  from shadowing in-form actions.
- **Regression test**: `autofill-engine.test.ts` → "falls back to the owner document when the
  button is outside the scope".

### BUG-7 — `isVisible` forced a layout on every control
- **Where**: `src/core/dom-scanner.ts` (`isVisible`).
- **Behavior**: `getBoundingClientRect` was called on every control even when the document had no
  layout (jsdom, pre-render, `display:none` subtrees), forcing layout on hot paths like
  `scanControls`.
- **Fix**: the `docHeight === 0` fast path now runs *before* the per-element rect call, so
  elements are treated as visible without forcing layout when there is none.
- **Regression test**: `dom-scanner.test.ts` → "isVisible skips layout when the document has no
  layout" (asserts the element rect is never read).

### BUG-8 — No per-run report was produced
- **Where**: `src/core/autofill-engine.ts` (`buildReport`, `finish`, `start`).
- **Behavior**: recorded navigation steps were raw texts with no structured run log; there was no
  way to see what a run touched, how long it took, or why it stopped.
- **Fix**: `RunReport` is built in `finish()` and exposed via `progress.runReport` (and therefore
  the popup/background session). It includes timings (scan/detect/fill/resume/total),
  navigation steps, warnings, resume status, company/role/url, field counts, and the stop reason.
- **Regression tests**: `autofill-engine.test.ts` → "emits a run report when the run finishes"
  and "reports success when submitted".

## Not fixed (out of scope for this milestone)

- Dictionary expansion (`field-dictionary.ts`, `src/adapters/greenhouse.ts`) — deferred until real
  validation discovers missing mappings.
- Manual-mode resume UI (`supportsManualMode`) — flag exists; the manual fallback currently
  surfaces only in the run report / popup warning.
- Engine is single-threaded per tab; a long fill still blocks the resume loader and follow-up
  popup messages (pre-existing, documented in KNOWN_LIMITATIONS.md).

## Verification

- `npm run compile` — clean.
- `npm test` — 82/82 passing (9 test files).
- `npm run build` — succeeds (content.js 51.58 kB, background.js 5.74 kB).
- No `zod` in the content/background bundles.
