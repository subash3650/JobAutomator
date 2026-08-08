# Form Validation Signal Taxonomy

## Validation timing categories

- **On-blur validation**: field validates when focus leaves it. Most
  common pattern for individual text fields. `[OBSERVED-PATTERN]`
- **Live/as-you-type validation**: validates on every keystroke, common
  for password strength meters and character-count-limited fields.
- **On-submit validation**: entire form/step validates only when
  `NAVIGATE_FORWARD`/`SUBMIT_FINAL` is triggered; this is the most
  reliable moment for an engine to check for errors since earlier
  partial states may be intentionally incomplete.
- **Async/server validation**: requires a round-trip (e.g. checking an
  email isn't already registered, or that an uploaded resume parses
  successfully). Signaled by a `PENDING` state followed by a delayed
  `alert`/`status`, not an immediate one.

## Standardized signals `[VERIFIED]`

- `aria-invalid="true"` on the field.
- `aria-describedby` pointing to the error message element.
- `required` / `aria-required="true"` marks mandatory fields (absence of
  a value at submit time is the single most common validation failure
  category across all form types).
- `role="alert"` or an `aria-live="assertive"` region for the error text
  itself, so it's announced without requiring focus to move there.

## Common validation rule categories (domain-independent)

| Category | Applies to field_types | Example message pattern |
|---|---|---|
| required/missing | any | "This field is required" |
| format mismatch | email, phone, url | "Please enter a valid email address" |
| length bounds | short_text, long_text | "Must be at least N characters" / "Maximum N characters" |
| numeric/range bounds | numeric_range, date | "Value must be between X and Y" |
| file constraints | file_attachment | "File must be under 5MB" / "Only PDF, DOC, DOCX allowed" |
| dependent-field consistency | numeric_range (min/max pairs), date ranges | "End date must be after start date" |
| uniqueness (server-checked) | email, url | "An account with this email already exists" |
| selection-count bounds | multi_select | "Select at least 1" / "Select up to 5" |

## Summary vs. inline errors

Many multi-field steps show **both**:
- Inline errors directly beneath/beside each offending field.
- A summary block (often at top of form, `role=alert` or a styled
  banner) listing all errors, sometimes with anchor links that focus the
  corresponding field on click.

An engine should prefer resolving from the **summary block** first when
present (single scan point) and use inline errors to disambiguate which
specific field within a `structured_repeating_group` instance failed.

## Distinguishing "blocked, fixable by re-entering data" from "blocked,
needs external input"

This distinction matters for automation planning:
- **Fixable inline**: standard validation errors above — resolvable by
  re-entering data in the same field per the message.
- **Not fixable inline**: e.g. "file failed virus scan," "resume could
  not be parsed, please try a different format" — these require a
  different remediation (different file, different value entirely) and
  should be treated as a distinct failure category rather than retried
  verbatim (see `state/page_state_transitions.md`, BLOCKING_STATE).

## Sources

- WAI-ARIA APG: guidance on invalid state — https://www.w3.org/WAI/ARIA/apg/
- WCAG 2.2 Success Criterion 3.3.1 (Error Identification) / 3.3.3 (Error
  Suggestion) — https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html
- MDN: Client-side form validation — https://developer.mozilla.org/en-US/docs/Learn/Forms/Form_validation
