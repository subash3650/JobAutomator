# Semantic UI Intelligence Engine — Knowledge Base

## Purpose

This knowledge base is the reference data layer for a **domain-independent
Web Interaction Intelligence Layer**: a system that understands a web page
the way a sighted, literate human does — by reading labels, structure,
state, and intent — rather than by matching CSS selectors or DOM paths
that break the moment a class name changes.

The knowledge base is organized so it can be consumed by:

- a **perception module** (maps a raw DOM/accessibility-tree snapshot to
  semantic components),
- a **state module** (figures out what "mode" the page is in — loading,
  form, modal, error, confirmation, etc.),
- an **intent module** (maps a user or agent goal to the semantic action
  needed, e.g. "move forward" → `NEXT_STEP` intent → candidate elements
  with that role),
- a **verification module** (confirms an action had the expected effect).

Job application flows are the *first test domain* because they are
unusually rich in steppers, modals, uploads, and validation — but nothing
in this schema references job platforms by name at the ontology level.
Platform specifics belong in thin **adapters**, not in the core model.

## Pipeline this KB supports

```
Browser
  ↓
Page Snapshot        (DOM + accessibility tree + visual layout)
  ↓
Semantic Understanding (this KB: component ontology, ARIA patterns)
  ↓
State Detection        (this KB: state/page_state_transitions.md)
  ↓
Intent Recognition      (this KB: ontology/intent_dictionary.yaml)
  ↓
Action Planning
  ↓
Execution
  ↓
Verification
```

## Directory structure

```
knowledge/
  ontology/
    ui_components.yaml       - canonical component taxonomy
    intent_dictionary.yaml   - semantic intents + aliases + context
    button_semantics.yaml    - button-role taxonomy (not job-specific)
    form_field_types.yaml    - canonical field type taxonomy
  accessibility/
    aria_patterns.md         - ARIA roles, relationships, tree shapes
    accessible_labels.md     - accessible-name computation & label patterns
  ui_patterns/
    modals.md                - dialog/overlay structural patterns
    uploaders.md              - file upload widget patterns
    steppers_progress.md      - multi-step / progress indicator patterns
    multistep_forms.md        - step ordering & flow patterns (generic)
  state/
    page_state_transitions.md - page/app state machine
    interaction_flows.md      - generic interaction flow templates
  validation/
    validation_patterns.md    - field validation signal taxonomy
  datasets/
    synonyms.json
    button_labels.json
    intent_dictionary.json
    field_types.json
  reports/
    architecture.md           - design rationale, extensibility notes
```

## Confidence & sourcing convention

Every claim in this KB is tagged:

- `[VERIFIED]` — drawn from a named public spec or documentation
  (WAI-ARIA Authoring Practices, MDN, WHATWG HTML spec, W3C).
- `[OBSERVED-PATTERN]` — a structural pattern that recurs across many
  independently-built sites/component libraries, inferred from general
  knowledge of common frontend frameworks and design systems rather than
  from a single source.
- `[HYPOTHESIS]` — a plausible pattern worth testing against real
  snapshots before the engine relies on it.

This lets the automation engine weight signals differently: `[VERIFIED]`
facts (e.g. "`aria-expanded` on a trigger indicates disclosure state")
can be trusted structurally; `[OBSERVED-PATTERN]` facts should be backed
by a secondary signal (text content, position) before acting on them.

## Primary sources used throughout

- W3C WAI-ARIA Authoring Practices Guide (APG) — https://www.w3.org/WAI/ARIA/apg/
- WAI-ARIA 1.2 spec — https://www.w3.org/TR/wai-aria-1.2/
- MDN Web Docs (ARIA, HTML forms, accessible name computation) — https://developer.mozilla.org/
- HTML Living Standard (WHATWG) — https://html.spec.whatwg.org/
- Accessible Name and Description Computation 1.2 — https://www.w3.org/TR/accname-1.2/
