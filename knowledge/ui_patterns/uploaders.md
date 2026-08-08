# File Upload Widget Patterns

## Baseline: the native primitive `[VERIFIED]`

Every upload widget, no matter how customized, is backed by
`<input type="file">` somewhere in the DOM, because that's the only
element that can open the OS file picker. HTML spec:
https://html.spec.whatwg.org/multipage/input.html#file-upload-state-(type=file)

Key native attributes:
- `accept` — hints allowed MIME types/extensions (advisory, not enforced
  server-side).
- `multiple` — allows selecting more than one file.
- `capture` — mobile camera capture hint.

## Common presentation layers over the native input

1. **Hidden-input + styled-label proxy** — the native input is visually
   hidden (`opacity:0`, `position:absolute`, or `display:none` with a
   `<label for>` acting as the click target so it stays keyboard/
   screen-reader operable). The visible "Upload"/"Browse" button *is*
   the label. `[OBSERVED-PATTERN]`, extremely common because it's the
   simplest way to restyle a file input while staying accessible.

2. **Drag-and-drop dropzone** — a region with dashed border, an icon,
   and text like "Drag and drop your file here, or browse" that both
   accepts HTML5 drag events (`dragover`/`drop`) *and* contains/triggers
   a hidden file input as a fallback for click/keyboard users. A
   well-built dropzone always keeps the click/keyboard path since
   drag-and-drop alone is not accessible.

3. **Component-library wrappers** (Dropzone.js, FilePond, Uppy,
   FineUploader, Uploadcare, react-dropzone, Cloudinary upload widgets,
   framework-specific wrappers in Angular/Vue) — these add: file
   previews, progress bars per file, client-side validation
   (type/size), and remove buttons. Structurally they still reduce to
   pattern (1) or (2) underneath.

## Structural anatomy after a file is selected

```
upload_control (pattern 1 or 2)
  └── (on file selected) →
        file_preview_item
          ├── filename text
          ├── file size text (often formatted, e.g. "248 KB")
          ├── progress_indicator_determinate (during upload, if async)
          ├── success indicator (checkmark icon / "Uploaded" status text)
          └── REMOVE_ATTACHMENT control (icon-only 'x' or "Remove" text)
```
`[OBSERVED-PATTERN]` — near-universal shape across upload libraries.

## Distinct upload sub-flows worth modeling separately

- **Direct upload**: file is sent as part of the eventual form
  submission (no separate network call). No per-file progress bar is
  needed; success is inferred later from overall form submission.
- **Async/eager upload**: file uploads immediately on selection (common
  in SPA flows so the server can parse/validate it — e.g. resume
  parsing). Look for a `progressbar` appearing right after selection and
  a `status`/`alert` region reporting success or failure before the user
  proceeds.
- **Pick-from-existing**: some flows let a returning user choose a
  previously uploaded file instead of uploading a new one — a
  `listbox`/`radiogroup` of prior filenames with a distinct "Upload new
  file instead" option. This is a materially different widget from (1)
  and (2) and should be recognized as its own pattern rather than
  forced into the dropzone shape.

## Nearby-text signals worth extracting

Upload regions almost always carry adjacent constraint text — this is
high-value structured data for a semantic engine because it predicts
*why* an upload might fail before it happens:

- Accepted formats, e.g. "PDF, DOC, DOCX" (maps to validation rule)
- Max size, e.g. "up to 5 MB" / "up to 10MB"
- Required vs optional framing, e.g. "required" asterisk or explicit text

## Detection procedure

1. Find `input[type=file]` in the DOM (may be visually hidden — don't
   filter by visibility alone).
2. Resolve its accessible name via `accessible_labels.md` procedure —
   usually inherited from a wrapping/associated `label` acting as the
   visible trigger.
3. Classify sub-intent (`UPLOAD_RESUME` / `UPLOAD_COVER_LETTER` /
   `UPLOAD_PORTFOLIO` / generic `UPLOAD_DOCUMENT`) from the accessible
   name and nearby heading text via `ontology/intent_dictionary.yaml`.
4. After interacting, watch for the `file_preview_item` subtree and any
   `progressbar`/`status`/`alert` that follows, to verify success before
   treating the field as complete.

## Sources

- HTML Living Standard, `<input type=file>` — https://html.spec.whatwg.org/multipage/input.html#file-upload-state-(type=file)
- MDN: `<input type="file">` — https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/file
- MDN: Using drag and drop with files — https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API/File_drag_and_drop
