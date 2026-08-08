# Known Limitations

Deliberate, accepted constraints of the current stabilization build. Items here are documented
rather than silently handled. Anything marked *pre-existing* was already true before this
milestone and was not changed because the stabilization rules forbid rewrites.

## Engine

- **Single-threaded per tab** *(pre-existing)*: the `AutofillEngine` runs one loop per tab. A long
  fill blocks the resume loader and follow-up popup messages on that tab. Not changed because
  threading the engine would be a rewrite.
- **`chooseAction` falls back to the page** *(mitigated, not eliminated)*: when the scope contains
  no classifiable button, `chooseAction` searches the scope's owner document. This is required to
  reach sticky-footer / modal-chrome buttons, but it can also surface unrelated page buttons.
  Mitigations: scope-first priority and adapter `skipButtonSelectors`. Forms whose action is
  still reachable inside the scope are never shadowed.
- **Text-based button detection**: buttons without accessible text (icon-only) are not classified.
  An unclassified generic primary submit is used as a fallback only when nothing else matches.
- **Run report `company`/`role` can be empty**: the values come from the adapter's `detect()`
  `job` context. On Greenhouse apply-form pages the adapter returns `job: null`, so those runs
  report only `platform`/`url`. No hardcoded per-page logic was added to compensate (per rules).
- **Manual resume fallback has no UI** *(pre-existing)*: `supportsManualMode` exists but there is
  no manual-mode UI. When auto-upload cannot be verified the run report records
  `resumeUpload: 'manual'` and the popup shows a warning; the user still has to attach the file by
  hand before submitting.
- **Resume sizing is not timing-guarded** *(pre-existing)*: loading reads `ArrayBuffer` + disk with
  no timing budget. Correct, but a very large resume can stall the run start.

## Detection / DOM

- **`isVisible` fast path returns `true` when the document has no layout**: when
  `documentElement` height is 0 (jsdom, pre-render) visibility is assumed rather than measured.
  This avoids forced layout but cannot distinguish truly hidden elements in that state.
- **`waitForControl` uses a full subtree observer**: it checks `findScope` + `hasFormControls` on
  every mutation batch. Correct and jank-free, but heavier than a targeted selector wait would be;
  the timeout still bounds it (`STEP_TIMEOUT_MS`).
- **`fieldFingerprint` ignores element content changes** *(pre-existing)*: it hashes ids/names/
  labels/types only, so two steps that swap a field's value (but not identity) can look identical
  to the no-change detector. Deliberate: recomputing content fingerprints would force layout.

## Dictionary / adapters

- **Dictionary expansion deferred**: `field-dictionary.ts` and `src/adapters/greenhouse.ts` were
  not extended in this milestone. New mappings are added only after real validation reports
  discover a missing match — do not guess.
- **Field detection is confidence-gated**: `MIN_FILL_CONFIDENCE` fields are skipped, never
  guessed. Skips appear in the fill/run reports as `skipped` / `fieldsMissing`.

## Tooling / environment

- `rg` is not installed on this machine — use `Select-String` for searches.
- `el.files` is nullable in the codebase (jsdom/types) — always read via
  `(el.files?.length ?? 0)`.
- `DataTransfer` exists in jsdom only via the `vitest.setup.ts` shim; `ArrayBuffer` isolation
  checks do not run under jsdom.
