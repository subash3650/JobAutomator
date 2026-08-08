# Accessible Name Computation & Label Relationships

The **accessible name** is the single most reliable "what does this
element mean" signal, because browsers compute it via a standardized
algorithm (not something a redesign silently breaks without also
breaking the site for screen-reader users, which teams generally avoid).

## Resolution order `[VERIFIED]` (per W3C Accessible Name and Description Computation 1.2)

For most interactive elements, the accessible name is computed by
checking, in order, until one yields a non-empty value:

1. `aria-labelledby` (concatenated text of referenced elements)
2. `aria-label`
3. Native labeling mechanism:
   - `<label for=id>` / wrapping `<label>` for form controls
   - `<button>`/`<a>` visible text content
   - `alt` attribute for `<img>` used as the control
   - `title` attribute (last resort, also used as a tooltip)
4. `placeholder` — **not** a reliable accessible name substitute; many
   sites misuse placeholder as the only label, which is a known
   accessibility anti-pattern. A perception module should treat a
   placeholder-only field as **lower confidence** for field identity and
   corroborate with nearby heading/section text.

## Label relationship patterns to detect

- **Explicit label**: `<label for="field-id">Full name</label>` +
  `<input id="field-id">`. Strongest signal.
- **Implicit/wrapping label**: `<label>Full name <input></label>`.
  Equally strong, no `id` needed.
- **`aria-labelledby` pointing elsewhere**: label text lives in a
  different DOM location (e.g. a heading above a fieldset) referenced by
  id. Common in custom design-system components.
- **Group labeling via `<fieldset>`/`<legend>`**: used for radio groups
  and checkbox groups — the `legend` text is the group's accessible
  name/question text, individual `label`s name each option.
- **Visually-hidden label**: label text present in the DOM but styled
  off-screen (`sr-only`/`visually-hidden` classes) — visually invisible
  but a valid, spec-compliant accessible name. A perception module using
  the accessibility tree will still see it; a purely visual model will
  miss it, which is one reason to prefer the accessibility tree.

## Common accessible-name text patterns worth building a synonym table around

Field questions are frequently phrased as full sentences rather than
short labels, especially for compliance-sensitive questions. Treat the
following as **question templates** whose field_type and intent can be
inferred from keywords inside them, not just exact string match:

- Work authorization: contains "authorized to work" / "eligible to
  work" / "sponsorship" → `boolean_choice`, high-sensitivity field.
- Disability/veteran/self-identification: contains "disability" /
  "veteran status" / "gender identity" / "race/ethnicity" → usually
  `single_select` or `radio_group`, frequently with an explicit
  "Prefer not to say" option — a pattern worth flagging distinctly since
  these are voluntary self-identification questions in many
  jurisdictions, not eligibility questions.
- Availability: contains "notice period" / "start date" / "available
  from" → `date` or `numeric_range`.
- Relocation: contains "relocate" / "willing to move" → `boolean_choice`.

## Anti-patterns a robust engine must tolerate

- Icon-only controls with no `aria-label` (accessibility bug, still
  common). Fallback: infer from icon `<title>`/`aria-hidden` SVG
  siblings, tooltip-on-hover text, or container_signal from
  `button_semantics.yaml`.
- Placeholder-as-label (see above) — corroborate, don't fully trust.
- Duplicate/generic accessible names (e.g. multiple buttons all named
  "Edit") — must be disambiguated using container_signal (which card/row
  is this "Edit" inside?) rather than name alone.

## Sources

- W3C Accessible Name and Description Computation 1.2 — https://www.w3.org/TR/accname-1.2/
- MDN: Accessible name — https://developer.mozilla.org/en-US/docs/Glossary/Accessible_name
- W3C WAI: Labeling Controls tutorial — https://www.w3.org/WAI/tutorials/forms/labels/
