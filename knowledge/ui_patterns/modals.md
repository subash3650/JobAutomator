# Modal / Overlay Structural Patterns

## Structural anatomy (framework-independent)

Almost every modal implementation — React portals, HeadlessUI, Radix,
Material UI, Ant Design, Bootstrap, Tailwind-based custom components,
ShadCN, Angular Material — converges on the same *logical* structure,
even though the DOM/CSS differs completely:

```
overlay/backdrop (dims the page behind)
  └── dialog container  [role=dialog|alertdialog, aria-modal=true]
        ├── header
        │     ├── title  (referenced by aria-labelledby)
        │     └── close control (icon-only, top-right — DISMISS_DIALOG)
        ├── body (message, form fields, or content)
        └── footer
              ├── secondary/tertiary button(s) (left or bottom)
              └── primary button (right or top on mobile)  — main CTA
```
`[VERIFIED]` container role/attributes per WAI-ARIA APG Dialog pattern;
`[OBSERVED-PATTERN]` header/body/footer visual arrangement, which is a
convention rather than a spec requirement.

## Behavioral contract `[VERIFIED]` (APG Dialog pattern)

- **Focus trap**: Tab/Shift+Tab cycle only within the dialog while open.
- **Initial focus**: moves into the dialog on open (commonly the first
  focusable element, or the dialog container itself if no sensible
  default exists).
- **Escape handling**: `Esc` closes non-destructive dialogs. For
  `alertdialog` (a decision the user must actively make), some
  implementations intentionally disable Escape to force an explicit
  choice — a signal that the dialog is guarding a consequential action.
- **Focus return**: closing the dialog returns focus to the element that
  triggered it (spec-recommended, not universally implemented).
- **Backdrop click**: closing on backdrop click is a common but
  *non-standardized* convenience; some flows deliberately disable it for
  alertdialogs to prevent accidental dismissal.

## Distinguishing dialog *purpose* from structure alone

| Pattern | Structural tell | Purpose |
|---|---|---|
| `alertdialog` role, single message + one/two buttons | short body text, no form fields | Confirmation / warning before a consequential action |
| `dialog` role with a `<form>` inside | input fields present | In-place data collection without leaving the page |
| `dialog` with only an image/large content + close | minimal chrome | Content preview/lightbox |
| `dialog` appearing automatically shortly after page load, contains promotional text | no user-initiated trigger visible | Interstitial/announcement — generally safe to dismiss and treat as non-essential to the task |

## Framework fingerprints (useful for perception heuristics, not selectors)

`[OBSERVED-PATTERN]`, general knowledge of common libraries — verify
against a live snapshot before relying on any single one:

- **React portals**: dialog DOM node is typically appended near
  `document.body`, structurally detached from the trigger that opened
  it — a useful signal that "this subtree is an overlay" even before
  reading ARIA roles.
- **Radix/HeadlessUI-style unstyled primitives**: tend to be very
  ARIA-attribute-complete (they exist specifically to provide correct
  accessibility semantics), so `role`/`aria-*` detection is unusually
  reliable on sites built with them.
- **Bootstrap-style modals**: historically relied more on visible
  classes than full ARIA wiring in older versions; newer versions add
  proper `role=dialog`/`aria-modal`. Don't assume presence of the role —
  verify per snapshot.

## Recommended detection procedure for a perception module

1. Look for `role=dialog` / `role=alertdialog` with `aria-modal=true`
   appearing in the accessibility tree that wasn't present in the prior
   snapshot.
2. Resolve its accessible name via `aria-labelledby`/`aria-label`.
3. Enumerate its focusable descendants and classify each button via
   `ontology/button_semantics.yaml`.
4. Classify the dialog's purpose using the table above before deciding
   what "success" looks like (e.g. for a confirmation dialog, success =
   dialog closes + underlying state changed; for a data-collection
   dialog, success = form fields validate + dialog closes).

## Sources

- WAI-ARIA APG: Dialog (Modal) — https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
- WAI-ARIA APG: Dialog (Non-Modal) — https://www.w3.org/WAI/ARIA/apg/patterns/dialog/
