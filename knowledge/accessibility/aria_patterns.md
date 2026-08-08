# ARIA Patterns as a First-Class Semantic Signal

Accessibility metadata is the single best source of durable semantics,
because it is standardized (W3C) and because sites that break it fail
legal/compliance accessibility audits — so well-maintained sites keep it
accurate even when they restyle constantly. `[VERIFIED]` items below are
drawn from the WAI-ARIA 1.2 spec and the ARIA Authoring Practices Guide
(APG): https://www.w3.org/TR/wai-aria-1.2/ and https://www.w3.org/WAI/ARIA/apg/

## Core roles a perception module should watch for

| Role | Signals | Typical semantic |
|---|---|---|
| `button` | clickable, single accessible name | `[VERIFIED]` immediate action |
| `link` | navigates, has href in underlying anchor | `[VERIFIED]` navigation, not action |
| `textbox` | editable, single/multi-line via `aria-multiline` | `[VERIFIED]` free text entry |
| `combobox` | has popup, `aria-expanded`, `aria-controls` | `[VERIFIED]` constrained-choice entry |
| `listbox` / `option` | selectable list | `[VERIFIED]` discrete choice set |
| `checkbox` | `aria-checked` true/false/mixed | `[VERIFIED]` independent toggle |
| `radio` / `radiogroup` | `aria-checked`, one true per group | `[VERIFIED]` mutually exclusive choice |
| `dialog` / `alertdialog` | `aria-modal`, labelled | `[VERIFIED]` overlay; alertdialog = requires a decision |
| `status` | polite live region | `[VERIFIED]` non-urgent update (e.g. "Saved") |
| `alert` | assertive live region | `[VERIFIED]` urgent update (e.g. validation error) |
| `progressbar` | `aria-valuenow/min/max` | `[VERIFIED]` determinate progress; absent value = indeterminate |
| `tablist`/`tab`/`tabpanel` | `aria-selected`, `aria-controls` | `[VERIFIED]` switchable views |

## Relationship attributes (often more reliable than role alone)

- `aria-labelledby` / `aria-label` — resolves the **accessible name**;
  always prefer this over nearby visible text guessing when present.
  `[VERIFIED]` per Accessible Name and Description Computation spec
  (https://www.w3.org/TR/accname-1.2/).
- `aria-describedby` — points to supplementary text (hint, error message,
  file-size limit). A perception module should treat this as "read this
  too before acting," e.g. to catch a validation error tied to a field.
- `aria-controls` — links a trigger to the region it opens/affects
  (e.g. a combobox to its listbox, a tab to its panel).
- `aria-current` — marks the "current" item in a set. Value `"step"` is
  the standardized way to mark the active node in a **stepper**.
  `[VERIFIED]` WAI-ARIA 1.2, `aria-current` enumerated values.
- `aria-expanded` — disclosure state of a trigger (dropdown open/closed,
  accordion section open/closed). `true`/`false` presence itself signals
  "this element controls a collapsible region."
- `aria-invalid` — set to `true` on a field that has failed validation;
  a very strong, standardized "this field has an error" signal.
  `[VERIFIED]` HTML/ARIA validation guidance.
- `aria-required` (or native `required`) — marks mandatory fields.
- `aria-busy` — container is updating/loading; avoid reading/acting on
  its contents until it clears.
- `aria-live` (`polite` / `assertive`) — marks a region whose content
  changes should be announced; toast notifications and inline validation
  messages are the two most common uses.

## Common role *combinations* (structural fingerprints)

These combinations are more reliable than any single role because they
describe a small subtree, not one node:

1. **Modal confirmation dialog**
   `dialog[aria-modal=true][aria-labelledby=heading-id]` containing a
   heading, body text, and a button group with one `primary_cta` and one
   `secondary_action`/`tertiary_link_style_action`.
   `[VERIFIED]` APG Dialog (Modal) pattern.

2. **Editable combobox with filtered results**
   `combobox[aria-expanded][aria-controls=listbox-id]` + a sibling
   `listbox[id=listbox-id]` containing `option` children that change as
   the textbox value changes.
   `[VERIFIED]` APG Editable Combobox pattern.

3. **Stepper / wizard**
   A container (often `nav` or plain `ol`/`ul`) whose children each
   represent a step; the active one carries `aria-current="step"`.
   Completed steps are frequently marked via a visually-hidden text node
   ("Completed") rather than a dedicated ARIA state — this is an
   `[OBSERVED-PATTERN]`, not a spec requirement, so treat visual
   checkmark icons + `aria-current` together as the reliable signal pair.

4. **Field + inline error**
   `textbox[aria-invalid=true][aria-describedby=error-id]` with a sibling
   element `id=error-id` holding the error text, often also
   `role=alert` or inside an `aria-live=polite` region.
   `[VERIFIED]` combination of accname + live-region conventions.

5. **File upload trigger**
   A visually-hidden native `<input type=file>` paired with a `button`
   or `label` that has the visible/accessible text ("Upload," "Browse").
   The accessible name usually lives on the *proxy* element, not the
   hidden input. `[OBSERVED-PATTERN]`.

## Accessibility-tree-first detection strategy

1. Prefer the accessibility tree (roles + accessible names + states)
   over raw DOM/CSS whenever the browser exposes it (e.g. via
   Chromium's `Accessibility` domain / Playwright's `accessibility`
   snapshot). This is the same tree screen readers consume, so it is the
   most "renderer-restyle-proof" signal source.
2. Fall back to visual+text heuristics from `ui_patterns/` only when a
   role/label is missing or generic (e.g. an unlabeled `div` acting as a
   button — a genuine accessibility bug, but common enough that a robust
   engine needs a fallback).
3. Never rely on `id`/`class` strings as semantic signals; they are
   explicitly excluded from this KB's methodology because they are the
   least stable part of a page across redesigns and framework upgrades.

## Sources

- WAI-ARIA 1.2, W3C Recommendation — https://www.w3.org/TR/wai-aria-1.2/
- WAI-ARIA Authoring Practices Guide (APG) — https://www.w3.org/WAI/ARIA/apg/
- Accessible Name and Description Computation 1.2 — https://www.w3.org/TR/accname-1.2/
- MDN: ARIA reference — https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA
