# Multi-Step Form Flow Patterns

## Generic multi-step flow shape

Regardless of domain, multi-step flows converge on this abstract shape:

```
ENTRY (single CTA on a detail/landing page)
  → STEP_1 .. STEP_N   (each: field group + NAVIGATE_FORWARD/BACK)
  → REVIEW (read-only summary of all entered data)
  → SUBMIT_FINAL
  → CONFIRMATION (state, not usually further input)
```

This shape recurs far beyond job applications — checkout flows,
onboarding wizards, account setup, insurance quote forms, tax software
all follow the same skeleton. Modeling it generically (rather than as
"the job application flow") is what makes this KB reusable.

## Step-name vocabulary observed across data-collection flows

These are **field-group categories**, not fixed step order — different
implementations order and merge them differently, which is exactly why
an engine should recognize the *category* from field content rather
than assume a fixed position:

- `identity_info` — name, contact details, location
- `document_attachment` — resume/CV, cover letter, portfolio, supporting files
- `background_detail` — structured repeating groups (work history, education)
- `qualification_questions` — skills, yes/no eligibility questions, free-text prompts
- `preferences` — salary expectation, availability, relocation, notice period
- `consent_and_legal` — acknowledgements, equal-opportunity self-identification (voluntary)
- `review` — read-only aggregate view of everything above
- `confirmation` — terminal state after SUBMIT_FINAL

Two independently-built flows might order these as
`identity_info → document_attachment → background_detail → qualification_questions → review`
or as
`qualification_questions → document_attachment → background_detail → review` —
the category vocabulary stays constant even when the ordering doesn't,
which is why the engine's step-classifier should key off field content
signatures (see `ontology/form_field_types.yaml`) rather than position.

## Step transition triggers

- **Explicit**: user activates a `NAVIGATE_FORWARD`/`NAVIGATE_BACK`
  button.
- **Implicit/auto-advance**: rare but occurs for single-field steps
  (e.g. selecting a radio option immediately advances) — a perception
  module should treat a state-change (URL, stepper index, or DOM
  replacement) without an explicit click as still a valid step
  transition to detect, not only ones it triggered itself.

## Validation-gated transitions

`NAVIGATE_FORWARD` frequently performs client-side validation before
actually transitioning. Detecting a **blocked** transition:

- Stepper index / URL does not change after the action.
- One or more fields gain `aria-invalid=true` and an associated error
  message appears (see `accessibility/aria_patterns.md`, pattern 4).
- A `status`/`alert` live region announces a summary error (e.g. "Please
  fix the errors below") — common at the top of the step.

## Persistence patterns

- **Autosave**: some flows persist each field on blur/change with no
  explicit save action; look for a transient `status` message ("Saved")
  after field interaction as the confirming signal.
- **Explicit save-and-exit**: `SAVE_PROGRESS` intent, see
  `ontology/intent_dictionary.yaml`. Resulting confirmation is often a
  redirect to a dashboard/list view plus a toast.
- **No persistence (single-session only)**: refresh/navigation-away
  loses progress; if a `beforeunload` confirmation prompt or an
  in-app "Are you sure you want to leave?" `alertdialog` appears when
  navigating away, that's a strong signal this flow does *not*
  autosave.

## Review-step recognition

The review step is a particularly valuable state to detect reliably
because it's the last safe checkpoint before an irreversible
`SUBMIT_FINAL`. Signals:
- Read-only rendering of previously-editable field values (often as
  plain text or disabled inputs rather than active form controls).
- Per-section "Edit"/"Change" links that jump back to a specific earlier
  step (a strong distinguishing signal versus a normal step).
- The primary CTA on this screen is `SUBMIT_FINAL` rather than
  `NAVIGATE_FORWARD` — cross-check against `button_semantics.yaml`
  disambiguation rules.

## Sources

`[OBSERVED-PATTERN]` throughout — this file describes structural
conventions synthesized from general knowledge of how multi-step web
forms (checkout, onboarding, applications, quote tools) are commonly
built, not a single spec. Confidence should be validated against real
page snapshots before an engine treats any single ordering as fixed.
