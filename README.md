# AI Job Hunter

A personal Chrome extension that detects job applications and fills them automatically. Runs 100% locally. No accounts, no cloud, no backend.

## Status

**Milestone 2 (in progress)** — Agent Runtime + LinkedIn Search Collector. One-button START opens a
dedicated LinkedIn window, runs a search from saved preferences, and collects/dedupes jobs into a
local queue. Autofill (Milestone 1) still works per-application. Applying is **not** automated yet.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server with HMR |
| `npm run build` | Production build to `.output/chrome-mv3` |
| `npm run compile` | TypeScript typecheck |
| `npm test` | Run unit tests |

## Load in Chrome

1. `npm run build`
2. Open `chrome://extensions`
3. Enable **Developer mode**
4. **Load unpacked** → select `.output/chrome-mv3`
5. Open the extension Options to import `profile.json`, `templates.json`, `resume.pdf`, and `config.json` from `samples/`
6. Set your job-search keywords in the **Agent** tab, then press **Start Agent** in the popup

## Structure

- `entrypoints/` — background, content, popup, options
- `src/adapters/` — per-ATS adapters (linkedin/, greenhouse/, lever/, ...)
- `src/agent/` — BrowserController (agent window), QueueManager, AgentRuntime, LinkedIn search collector
- `src/core/` — config, logger, tracker, and the future autofill engine
- `src/storage/` — chrome.storage + IndexedDB access
- `src/messages/` — typed background ↔ content ↔ popup protocol
- `src/shared/` — types, schemas, defaults
- `samples/` — example `profile.json`, `templates.json`, `config.json`

## Agent flow

1. Popup **Start Agent** → background opens a dedicated, reusable window (reopens if closed)
2. Builds a LinkedIn jobs search URL from the Agent tab preferences
3. Navigates, waits for the search page, then scrolls and parses job cards
4. Enqueues results (dedupe by jobId/url) into `agent.queue` in `chrome.storage.local`
5. Queue is visible in the popup; state survives restarts (interrupted runs are requeued)

## Safety

- Never auto-submits by default. Always pauses at the review step.
- Auto-submit is an opt-in setting.
- The agent only searches and collects jobs; it never clicks Apply or submits (later phase).
