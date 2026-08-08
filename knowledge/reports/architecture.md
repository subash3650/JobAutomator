# Architecture & Design Rationale

## Design principle: semantics over selectors

Every file in this KB deliberately avoids referencing CSS classes,
element ids, or XPath. The reasoning:

- Selectors are the layer most likely to change across a redesign,
  framework migration, or A/B test.
- Accessible roles, names, and states are the layer *least* likely to
  change, because breaking them has a compliance cost (WCAG) most
  production teams actively avoid.
- Text/label conventions sit in between: fairly stable within a
  language/locale, but require a synonym dictionary (see
  `datasets/synonyms.json`) rather than exact-match rules.

## Layered signal model

```
Layer 4  Domain adapter        (thin, swappable, maps this KB's
                                categories onto a specific product)
Layer 3  Flow/state templates  (state/*, ui_patterns/multistep_forms.md)
Layer 2  Intent + component    (ontology/*)
Layer 1  Accessibility signals (accessibility/*)   ← most durable
Layer 0  Raw DOM / visual      (fallback only, lowest trust)
```

A perception module should always try to resolve a node's meaning
starting at Layer 1 and only fall back toward Layer 0 when required
signals (roles, accessible names) are missing — which is itself useful
information (a likely accessibility gap in the target site).

## Confidence propagation

Every dataset entry that isn't drawn directly from a W3C/WHATWG spec is
tagged `[OBSERVED-PATTERN]` or `[HYPOTHESIS]` at the file level (see
each file's header/footer). A consuming engine should:

1. Trust `[VERIFIED]` structural signals (roles, ARIA relationships) as
   near-certain.
2. Treat `[OBSERVED-PATTERN]` signals as strong priors that should be
   corroborated by at least one other independent signal (e.g. text +
   position, not text alone) before an irreversible action is taken.
3. Treat `[HYPOTHESIS]` signals (currently none included without a
   corroborating source, but the category exists for future entries
   derived purely from a single anecdotal observation) as suggestions
   for a human/reviewer to validate against live snapshots before they
   graduate to `[OBSERVED-PATTERN]`.

## Extensibility: adding a new domain

Because job applications only informed *test-domain vocabulary*
(`ui_patterns/multistep_forms.md` step-name categories,
`ontology/form_field_types.yaml` examples), extending to a new domain
(e.g. GitHub issue creation, a Salesforce case form, an internal
expense-report tool) should require:

1. A short domain adapter mapping that product's field categories onto
   existing `form_field_types.yaml` types (extend, don't fork, when a
   genuinely new type appears).
2. Confirming/extending `datasets/synonyms.json` with any
   domain-specific label variants not already covered.
3. No changes to `ontology/ui_components.yaml`,
   `accessibility/*`, or `state/page_state_transitions.md` — these are
   the domain-independent core and should remain stable.

## Explicit scope boundary

This KB intentionally excludes: CAPTCHA handling, OTP/email
verification automation, login-wall evasion, rate-limit circumvention,
and platform-specific scraping techniques. `AUTHENTICATE` and
`BLOCKING_STATE` exist in the ontology only so the engine can **detect
and pause/escalate** at these boundaries, not cross them autonomously.
Any future extension of this KB into those areas is out of scope for
this design.

## Suggested next steps for the engine itself (not part of this KB)

- Build the Layer 0/perception module against a real browser
  accessibility-tree API (e.g. Chrome DevTools Protocol
  `Accessibility.getFullAXTree`, or Playwright's `page.accessibility`)
  and validate the `[OBSERVED-PATTERN]` entries above against a sample
  of real, consented pages before relying on them structurally.
- Version this KB (e.g. semver) as it grows, since downstream
  intent-classification models will want to pin to a known schema.
