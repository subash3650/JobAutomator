# Steppers & Progress Indicators

These two component families are frequently confused but serve
different semantic purposes and should be modeled separately.

## Stepper (discrete, named stages)

**Purpose**: communicates *where the user is* within a known, named
sequence (e.g. Resume → Details → Questions → Review → Submit).

Structural signature:
- A horizontal (desktop) or vertical (mobile) row of nodes, each
  usually numbered and/or labeled with a short step name.
- Exactly one node marked "current" — via `aria-current="step"`
  `[VERIFIED]`, and/or a distinct fill color `[OBSERVED-PATTERN]`.
- Nodes before the current one are typically marked "completed" —
  often a checkmark icon replacing the number, sometimes only a color
  change with no additional accessible marker (an accessibility gap
  worth flagging, not relying on).
- Nodes after the current one are "upcoming" — usually visually muted,
  and frequently **not directly clickable** (can't skip ahead), while
  completed steps sometimes *are* clickable to allow going back.

Semantic uses for an automation engine:
- **Total step count** and **current index** let the engine estimate
  remaining work and detect whether an action advanced the flow (index
  incremented) or not (submission blocked by validation).
- **Step labels** are a strong prior for what fields to expect next —
  cross-reference against `ui_patterns/multistep_forms.md` step-name
  vocabulary.

## Progress indicator (continuous/aggregate completion)

**Purpose**: communicates *how much of a bounded task is done*, not
discrete named stages. Two flavors:

- **Determinate** — `progressbar` with `aria-valuenow/min/max`
  `[VERIFIED]`. Common for: profile completeness meters, single large
  file upload progress, percentage-complete on a long form.
- **Indeterminate** — `progressbar` without a value, or a generic
  `status`/spinner. Signals "working, unknown duration" — e.g. during
  page transitions, async validation, or server processing after
  SUBMIT_FINAL. An automation engine should **wait and re-snapshot**
  rather than act while an indeterminate indicator is present.

## Distinguishing the two from a snapshot alone

| Signal | Stepper | Progress bar |
|---|---|---|
| Discrete named nodes | yes | no |
| Numeric percentage/fraction shown | rare | common |
| Changes on navigation between pages/steps | yes | sometimes (aggregate forms) |
| Changes continuously during a single action (e.g. upload) | no | yes |

## Skeleton loaders vs. progress indicators

Skeleton loaders (`ontology/ui_components.yaml: skeleton_loader`) signal
*content* is loading (list results, a detail page); progress indicators
signal a *task/action* is in progress. Both should trigger a
"wait, don't act yet" response from an automation engine, but they
imply different expected next states — a skeleton resolves into content,
a progress bar resolves into a status message or a state transition.

## Sources

- WAI-ARIA `aria-current` — https://www.w3.org/TR/wai-aria-1.2/#aria-current
- WAI-ARIA APG: Meter / progressbar patterns — https://www.w3.org/WAI/ARIA/apg/patterns/
- MDN: `aria-valuenow`, `aria-valuemin`, `aria-valuemax` — https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes
