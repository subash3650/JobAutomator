# Generic Interaction Flow Templates

Reusable action sequences expressed purely in terms of intents and
states (from `ontology/intent_dictionary.yaml` and
`state/page_state_transitions.md`), so the same template applies to a
job application, a checkout, or an internal enterprise form.

## Template: Discover → Detail → Start Flow

```
1. STATE: CONTENT_RENDERED (a list/search results page)
2. INTENT: SEARCH_QUERY / FILTER_RESULTS   (optional, narrows the list)
3. INTENT: VIEW_DETAIL   (on a card component)
   → STATE: CONTENT_RENDERED (detail page)
4. INTENT: START_FLOW or QUICK_START_FLOW
   → STATE: FORM_ACTIVE (step 1) or MODAL_OPEN (in-page flow)
```

## Template: Linear Multi-Step Completion

```
loop while STATE == FORM_ACTIVE and not final step:
    fill fields per ontology/form_field_types.yaml
    INTENT: NAVIGATE_FORWARD
    STATE: PENDING
    if STATE == VALIDATION_ERROR:
        resolve flagged fields, retry NAVIGATE_FORWARD
    else:
        STATE: FORM_ACTIVE (next step) — continue loop

when at REVIEW step:
    verify all field categories in ui_patterns/multistep_forms.md
    are represented before proceeding
    INTENT: SUBMIT_FINAL
    STATE: PENDING → SUCCESS (or VALIDATION_ERROR → back to review)
```

## Template: Confirmation-Gated Destructive Action

```
1. INTENT: (any destructive action, e.g. REMOVE_ATTACHMENT, CANCEL_FLOW)
   → STATE: MODAL_OPEN (alertdialog)
2. classify dialog buttons via ontology/button_semantics.yaml
3. INTENT: CONFIRM_ACTION or DISMISS_DIALOG
   → STATE: MODAL closes; underlying state updates only if CONFIRM_ACTION taken
```

## Template: File Attachment

```
1. STATE: FORM_ACTIVE, field_type == file_attachment present
2. INTENT: UPLOAD_DOCUMENT (sub-intent per ui_patterns/uploaders.md)
3. STATE: PENDING (if async/eager upload) — wait for progressbar to resolve
4. verify success: file_preview_item present, no error status,
   REMOVE_ATTACHMENT control now available (confirms attachment registered)
5. if error status present: read the associated message,
   compare against validation/validation_patterns.md known failure causes
```

## Composability note

These templates are intentionally written as generic control-flow
skeletons over **intents and states**, not over any concrete platform's
DOM. A new domain (e.g. an internal expense-report tool) only requires
mapping its field categories onto `form_field_types.yaml` and confirming
its buttons match `intent_dictionary.yaml` aliases — the flow templates
above should apply unchanged.
