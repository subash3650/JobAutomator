# Page / Application State Model

A domain-independent state machine the engine can instantiate for any
page, so "what mode is this page in right now" is answered before
"what should I click."

## Core states

```
                ┌───────────┐
        ┌──────▶│  LOADING  │───────┐
        │       └───────────┘       │
        │                           ▼
┌───────────┐                 ┌───────────┐
│   IDLE     │◀───────────────│  CONTENT   │
│ (ready)    │                │  RENDERED  │
└─────┬──────┘                └─────┬─────┘
      │                             │
      │ user/agent action           │ contains a form
      ▼                             ▼
┌───────────┐                 ┌───────────┐
│  PENDING   │                │   FORM     │
│ (in-flight │                │  ACTIVE    │
│  request)  │                └─────┬─────┘
└─────┬──────┘                      │ validation fails
      │                             ▼
      │                       ┌───────────┐
      ├──────────────────────▶│  ERROR     │
      │  success               │  STATE     │
      ▼                       └───────────┘
┌───────────┐
│  SUCCESS   │
│  / RESULT  │
└───────────┘
```

## State definitions & detection signals

- **LOADING**: skeleton loaders present, `aria-busy=true` on main
  containers, or an indeterminate `progressbar`/spinner. No stable
  content to act on yet — engine should wait and re-snapshot.
- **CONTENT_RENDERED**: primary content is present and stable across two
  consecutive snapshots (no further DOM churn). Safe to read.
- **FORM_ACTIVE**: one or more editable fields are focusable/enterable;
  a primary CTA (`NAVIGATE_FORWARD`/`SUBMIT_FINAL`) is present.
- **MODAL_OPEN**: a `dialog`/`alertdialog` is present in the
  accessibility tree with `aria-modal=true`; underlying page is
  logically inert until it closes (see `ui_patterns/modals.md`).
- **PENDING**: an action was just taken (click/submit) and the engine is
  waiting for the resulting state; detect via a transient
  `progressbar`/`status`/disabled-button-with-spinner on the very
  control just activated.
- **VALIDATION_ERROR**: one or more fields carry `aria-invalid=true`
  and/or an `alert`/`status` region reports a problem; the flow did
  **not** advance.
- **BLOCKING_STATE**: a state that halts the flow and requires something
  the engine cannot or should not resolve autonomously — e.g. an
  authentication wall, a required external redirect, or a state the
  engine doesn't recognize. The correct response is to **surface this to
  a human/controller**, not to guess. (This KB intentionally does not
  cover automating past authentication or verification barriers — see
  README scope note.)
- **SUCCESS / CONFIRMATION**: terminal state after `SUBMIT_FINAL` for a
  given flow; typically a distinct page/section with confirmatory
  language ("submitted," "received," "thank you") and no further active
  form controls related to the just-completed flow.
- **EMPTY_STATE**: content area rendered but contains no items (e.g. "No
  results found") — distinct from LOADING and from an error; the engine
  should not treat this as a failure needing retry.

## Transition triggers worth logging

| From → To | Typical trigger | Verification signal |
|---|---|---|
| IDLE → PENDING | click on `NAVIGATE_FORWARD`/`SUBMIT_FINAL` | button becomes disabled and/or shows an inline spinner |
| PENDING → FORM_ACTIVE (next step) | successful validation | stepper index increments / new field set renders |
| PENDING → VALIDATION_ERROR | failed client validation | `aria-invalid` appears; URL/stepper index unchanged |
| FORM_ACTIVE → MODAL_OPEN | destructive action attempted | `alertdialog` appears |
| PENDING → SUCCESS | final submission accepted | navigation to a confirmation view/route |
| any → BLOCKING_STATE | auth/verification wall or unrecognized state | recognized login/verification UI, or no known state matches current snapshot |

## Why this matters for a selector-independent engine

CSS selectors describe *structure*; state detection describes
*meaning-in-context*. The same "Submit" button selector can correspond
to totally different states across two page loads (first click →
PENDING → VALIDATION_ERROR; second click → PENDING → SUCCESS). An engine
that plans actions off state (not just off a cached selector) can
correctly react to "the button still says Submit but the state changed
to VALIDATION_ERROR" without needing new code.
