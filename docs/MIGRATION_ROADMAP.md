# AI Job Hunter — New Architecture & Migration Roadmap

**Status:** Proposed. Supersedes the MV3 extension pipeline as the application engine.

The current extension is a working, 100%-local prototype (Milestone 2). It is **not** production
quality: selector-driven LinkedIn scraping, a 966-line `AgentRuntime`, ~10 message round-trips per
job, return-on-first-reply session checks, and a content script that owns the DOM. Every LinkedIn
CSS change is an incident.

This document analyzes what exists, decides what is reused / deleted / rewritten, and lays out a
phase-by-phase migration to an **AI-first Python backend** driving a Playwright browser.

---

## 1. What exists today (map)

| Layer | Files | Role |
|---|---|---|
| Entrypoints | `entrypoints/background.ts` (539), `entrypoints/content.ts` (777) | Message hub + agent runtime wiring; DOM autofill engine in page |
| Options UI | `entrypoints/options/**` (10 tabs) | Profile, templates, resume, config, agent prefs, tracker, debug, logs, unknown fields |
| Popup | `entrypoints/popup/App.tsx` (538) | Start/pause/stop agent, autofill controls, readiness |
| Agent runtime | `src/agent/runtime.ts` (873) | 966-line orchestration: search → collect → queue → apply, retries, traces |
| Browser control | `src/agent/browser-controller.ts`, `chrome-driver.ts` | Dedicated LinkedIn window, navigate, verify, screenshot via `chrome.tabs` |
| LinkedIn parsing | `src/agent/linkedin-search.ts` (500), `linkedin-apply.ts` (185) | Card parsing + Easy Apply detection — all hardcoded selectors |
| Session | `src/agent/session-guard.ts` | Login-state heuristics from URL/title/DOM markers |
| Queue | `src/agent/queue-manager.ts` | chrome.storage-backed job queue (status, attempts, retry) |
| Adapters | `src/adapters/{linkedin,greenhouse,universal}.ts` | Per-ATS `detect`/`formHints`/`fieldHints` |
| Autofill | `src/core/autofill-engine.ts` (509), `field-detector.ts`, `field-mapper.ts`, `field-dictionary.ts`, `dom-scanner.ts` | The generic form engine: scan controls → classify → fill → choose next/submit → advance |
| Support | `src/core/{logger,tracker,run-session,failure-capture,debug-capture,trace-buffer,question-matcher,overrides,unknown-fields,learning-db,dry-run,inspector,verification-panel}.ts` | Logging, tracking, debug/timeline, failure captures, field overrides |
| Data | `src/storage/index.ts`, `idb.ts`; `src/shared/{types,schemas,constants,keys}.ts` | chrome.storage.local + IndexedDB; typed contracts + Zod schemas |
| Messages | `src/messages/protocol.ts` | `Msg.*` (autofill) + `AgentMsg.*` (agent) |

Observations that drive the design:

- **The UI layer is message-thin.** Only `AgentTab` (`DomDiagnostic`) and `DebugTab` (`GetState`)
  send messages; everything else reads/writes `browser.storage.local` directly. Keeping the UI in
  the extension is nearly a pure data-import/display exercise.
- **There is no authentication or network code.** 100% local. "Auth" today = DOM login-state
  heuristics. The Python backend inherits nothing from the extension.
- **The value engine** (label classification, profile→value mapping, select scoring, resume
  upload, question templates) is real, test-covered logic — it must be ported, not discarded.
- **The selector logic** is the liability. Search cards, apply buttons, modal, job details are all
  hardcoded and already broken once this session.

---

## 2. Decision matrix

### Reuse (keep in the slimmed extension)

| Module | Why |
|---|---|
| `src/shared/types.ts`, `schemas.ts`, `constants.ts`, `keys.ts` | Profile/Templates/Config contracts + defaults. Also the source of truth for the Python Pydantic models. |
| `src/storage/index.ts`, `src/storage/idb.ts` | Popup/settings/profile persistence. Unchanged. |
| `src/core/tracker.ts` | Application records + CSV export (extension-side history mirror). |
| `src/core/logger.ts` | Ring logger for extension-side diagnostics. |
| `entrypoints/options/**`, `entrypoints/popup/**` | All UI. Popup becomes a thin remote-control for the backend (HTTP status + start/stop), settings/profile/resume stay local. |

### Delete (from the extension once the backend is live)

| Module | Replacement |
|---|---|
| `src/agent/*` (runtime, browser-controller, queue-manager, linkedin-search, linkedin-apply, session-guard, chrome-driver, trace-buffer) | Python pipeline + Playwright |
| `entrypoints/content.ts` | None — extension never touches DOM |
| `entrypoints/background.ts` agent half (`AgentRuntime`, `AgentMsg.*`) | None — replaced by HTTP calls to FastAPI |
| `src/messages/protocol.ts` `AgentMsg.*` | None |
| `src/core/run-session.ts`, `debug-capture.ts`, `failure-capture.ts`, `overrides.ts`, `unknown-fields.ts`, `learning-db.ts`, `dry-run.ts`, `verification-panel.ts`, `inspector.ts` | Python `logging/`, `state/`, failure-report system |
| `src/core/config.ts`, `src/core/autofill-engine.ts` | Python `pipeline/runner.py` + `apply/` |

### Rewrite (in Python)

| Concept | New home |
|---|---|
| Agent runtime loop | `app/pipeline/runner.py` (asyncio orchestrator) |
| Browser control | `app/browser/manager.py` (Playwright persistent context) |
| Queue manager | `app/pipeline/queue.py` + `app/state/store.py` |
| LinkedIn parsing | `app/pipeline/steps/` + `app/browser/interpreter.py` (AI-driven, no selectors) |
| Session guard | `app/auth/linkedin.py` + `storage_state` persistence |
| Autofill engine | `app/apply/easy_apply.py` (AI decision loop) |
| Field classification | `app/apply/field_classify.py` (heuristic prior for the AI) |
| Value resolution / resume | `app/apply/answers.py` |
| Trace / logs / failure capture | `app/logging/{structured,tracer,capture}.py` |

---

## 3. Target architecture (Phase 9 requirement)

```
Extension (popup + settings + profile + resume)   ── HTTP/SSE over localhost ──┐
                                                                                 ▼
                                                           FastAPI (app/api)
                                                                                 │
                                                                                 ▼
                                                           Task Queue (asyncio)
                                                                                 │
                                                                                 ▼
                                                           Playwright Worker
                                                                                 │
                                                                                 ▼
                                                           AI Decision Engine
                                                                                 │
                                                                                 ▼
                                                           Browser (Chromium)
```

Rules:

1. **The extension never manipulates DOM.** It only (a) stores the user's profile/settings/resume
   locally, (b) renders run status from the backend, (c) sends start/stop/pause commands.
2. **Every browser action is decided by the AI from a structured page snapshot** — never from a
   hardcoded CSS selector.
3. **Every action is recorded** (screenshot, DOM, a11y tree, visible text, timing, error, AI
   reasoning) — an immutable per-step ledger.
4. **Failures auto-produce a Failure Report** and are routed through a recovery policy.

---

## 4. Core contracts

### Page snapshot (Phase 4) — produced by `PageInterpreter`

```jsonc
{
  "page": "linkedin_easy_apply_modal",        // semantic page role (LLM-assigned or matched)
  "url": "https://www.linkedin.com/jobs/view/123",
  "title": "Software Engineer — Acme",
  "visible_text": "Step 2 of 4 ...",          // truncated, whitespace-collapsed
  "buttons":  [ { "id": 1, "label": "Next", "role": "button", "disabled": false,
                  "enabled": true, "aria": "Continue to next step", "hint": "primary" } ],
  "links":    [ ... ],
  "forms":    [ { "id": 10, "label": null, "controls": [12, 13] } ],
  "inputs":   [ { "id": 12, "kind": "select", "label": "Work authorization",
                  "required": true, "options": ["Yes", "No", "US citizen"], "value": null } ],
  "labels":   [ ... ],                          // label text → control id
  "dialogs":  [ { "id": 20, "title": "Easy Apply", "role": "dialog" } ],
  "checkboxes": [ ... ],
  "radios":   [ ... ],
  "headings": [ ... ]
}
```

Each node has a stable **element id** (assigned by the interpreter from `data-*`, `id`, `name`,
a11y role + index). The LLM references only these ids — never CSS.

### AI decision (Phase 5) — produced by `DecisionEngine`

```jsonc
{
  "reasoning": "Step shows Next (primary, enabled); resume already uploaded; no required fields unfilled.",
  "action": "click",
  "target": { "ref": "button", "id": 1 },
  "kind": "next",                              // next | review | submit | fill | select | upload | checkbox | wait | done | scroll | retry
  "confidence": 0.95
}
```

The LLM must also answer the Phase 5 questions from the snapshot, e.g.:

```jsonc
{
  "has_resume_upload": false,
  "has_additional_questions": true,
  "has_salary_question": true,
  "has_sponsorship_question": false,
  "has_work_authorization": true,
  "review_button": 3,
  "submit_button": null
}
```

### Step record (Phase 6) — `app/logging/capture.py`

```jsonc
{
  "step": 18,
  "action": { "action": "click", "target": { "id": 1 } },
  "result": "success",
  "duration_ms": 820,
  "screenshot": "runs/<run>/steps/018.png",
  "dom_snapshot": "runs/<run>/steps/018.html",
  "a11y_snapshot": "runs/<run>/steps/018.a11y.json",
  "page_snapshot": "runs/<run>/steps/018.page.json",
  "ai_reasoning": "...",
  "error": null
}
```

### Failure report (Phase 7) — `app/logging/capture.py`

```jsonc
{
  "run_id": "...", "job_url": "...", "step": 18,
  "current_url": "...", "screenshot": "...", "visible_text": "...", "dom": "...",
  "ai_explanation": "The modal disappeared after clicking Next.",
  "suggested_action": "reopen_modal", "recovery_policy": "modal_disappeared"
}
```

---

## 5. Provider independence (Phase 10)

One interface, five backends. All except Anthropic are reachable through OpenAI-compatible HTTP so
the same client code serves OpenAI / Groq / Ollama / local models.

```python
class LLMProvider(Protocol):
    name: str
    def chat_json(self, messages, schema, temperature=0.0) -> dict: ...
    def chat_text(self, messages, temperature=0.0) -> str: ...
```

| Provider | Client | Env |
|---|---|---|
| OpenAI | `openai` SDK | `AI_PROVIDER=openai`, `OPENAI_API_KEY` |
| Groq | OpenAI-compatible | `AI_PROVIDER=groq`, `GROQ_API_KEY`, `GROQ_BASE_URL` |
| Ollama | OpenAI-compatible | `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://localhost:11434/v1`, `OLLAMA_MODEL` |
| Local (vLLM/LM Studio/llama.cpp) | OpenAI-compatible | `AI_PROVIDER=local`, `LOCAL_BASE_URL`, `LOCAL_MODEL` |
| Claude | `anthropic` SDK | `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY` |
| Gemini | `google-genai` SDK | `AI_PROVIDER=gemini`, `GEMINI_API_KEY` |

All providers return **strict JSON** (tool/JSON mode where available); failures fall back to
schema-constrained parsing. The decision engine treats the provider as opaque.

---

## 6. Phased migration

Every phase is independently shippable and leaves the repo in a working state. The extension keeps
operating until Phase 5 switches it off.

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 — Backend skeleton (this repo now)** | Python project, config, LLM layer, interpreter, decision engine, action executor, task queue, FastAPI, structured logging. | `fastapi` serves `/health`; an end-to-end *headless* smoke run against a saved LinkedIn HTML fixture executes an AI-chosen action and writes a step ledger + failure report. |
| **1 — Extension slimming** | Remove `src/agent/*`, `entrypoints/content.ts`, agent half of background + protocol. Popup becomes HTTP remote control. Keep settings/profile/resume/tracker/logs UI. | Extension compiles with no reference to `AgentMsg`/`AgentRuntime`; popup reads backend status. |
| **2 — Auth & session persistence** | `app/auth/linkedin.py`: login once in a persistent Chromium context, save `storage_state.json` + cookies; re-login recovery. | `verify_login()` returns true after restart without re-auth. |
| **3 — Search + collect (AI-assisted)** | `steps/search.py`, `collect.py` using the interpreter; the AI identifies the results list and job-card click target; heuristic parser runs *only* as a cross-check for title/company/url. | A run collects ≥ N unique jobs across 2 different LinkedIn DOM variants with zero selector edits. |
| **4 — Easy Apply loop (AI-driven)** | `steps/open_job.py`, `apply/easy_apply.py`: open modal → per-step: snapshot → classify (Next/Review/Submit, resume, questions, salary, sponsorship, work auth) → fill from profile/answers → decide → act. Review gate before submit. | End-to-end dry-run on the `samples/detector-lab.html` fixture and a live sandbox job reaches Review without selector edits. |
| **5 — Cutover** | Popup Start/Stop now drives FastAPI; extension automation code deleted. `npm run build` still clean. | One full live run completes with the extension never opening a tab. |
| **6 — Recovery hardening** | Enable full recovery policies (modal/button/dialog/nav/session), failure reports wired to the tracker UI, backoff + retry budgets. | 5 consecutive failure-injection scenarios recover or report correctly. |

---

## 7. Risks & mitigations

| Risk | Mitigation |
|---|---|
| LLM cost/latency per step | Small snapshot (ids+labels+text, no raw HTML), per-step cache, gpt-4o-mini-class default, Ollama for free local runs. |
| LLM hallucinated actions | All actions validated by `ActionExecutor` against the snapshot ids; actions outside the snapshot are rejected; confirmation gate before submit. |
| LinkedIn anti-bot | Persistent context, human-like delays (borrow `humanDelayMs` concept), no parallel windows, session persistence. Still a ToS risk — documented, configurable, default-safe (review gate, no auto-submit). |
| Selector regression | By construction: no selectors in the hot path. Heuristics remain only as low-trust priors the AI may override. |
| Extension still installing | Phase 5 gates deletion; the slim extension is always buildable. |
| Provider outage | Decision engine falls back to a deterministic heuristic (the ported field/button classifier) — graceful degradation, logged. |

---

## 8. Notes on existing tests

15 test files (schemas, runtime, queue, search, apply-detector, browser-controller, field
mapper/detector/dictionary, dom-scanner, autofill-engine, run-session, question-matcher, tracker,
linkedin adapter). The value-logic tests (field mapper/detector, question matcher, select scoring)
are the ones to port to Python. UI and entrypoints are untested. `vitest.setup.ts` only shims
DataTransfer; modules self-guard on absent `browser`.
