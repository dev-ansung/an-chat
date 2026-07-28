# Execution instructions for an-chat

You are implementing `an-chat` end to end, unattended. There is no human available to answer questions mid-task — resolve ambiguity using the rules in this file and PLAN.md, make the most conservative reasonable choice, note what you chose and why in your final report, and keep moving. Do not stop to ask for confirmation between phases.

## Before you start

1. **Read `PLAN.md` and `MODEL.md` in full.** PLAN.md is the architecture reference: LLM client design, retry/regex subsystem, continuation, image input, UI structure, settings surface, and testing strategy. MODEL.md is the data model reference: the full Dexie schema and tree-based branching design, extracted out of PLAN.md into its own file. This file (`INSTRUCTIONS.md`) tells you *how to execute* that plan, in what order, and how to know when each step is actually done. PLAN.md and MODEL.md tell you *what to build*.
2. **`src/App.tsx` currently contains a hardcoded UI mockup** — no Dexie, no LLM client, no routing, no real state. It exists only as a visual reference for design decisions that are already fully described in PLAN.md §7 and §7a (message layout, action buttons, composer layout, settings tabs, etc.). You do not need to read `src/App.tsx` to understand those decisions — PLAN.md's prose is the authoritative, complete description. You **will** replace `src/App.tsx` entirely during Phase 2 with the real app shell; do not try to preserve or incrementally evolve the mockup's code, and do not treat its current file structure as load-bearing.
3. **Check current repo state before assuming a clean slate.** Run `git status` and `git log --oneline -10`. If `package.json` already lists dependencies described in PLAN.md §1, or `src/components/ui/` already has shadcn components installed, skip re-running those install steps — verify what's present with `ls`/`cat package.json` rather than blindly re-running `npx shadcn add` or `npm install` for things that already exist.
4. **The repo is not connected to a GitHub remote.** Skip any step that assumes `origin` exists (e.g. don't try to trigger GitHub Actions by pushing) unless a remote is already configured — check with `git remote -v` first. If there's no remote, still write `.github/workflows/deploy.yml` as specified (Phase 6) — just don't expect it to run.

## One resolved ambiguity from PLAN.md

PLAN.md §7 leaves the composer's "+" icon button's behavior open ("new/reset, exact behavior TBD"). Resolve it as: **clicking "+" starts a new conversation** (same action as the sidebar's "New chat" button — navigate to a fresh, empty conversation). This matches the icon's usual meaning elsewhere in the UI (sidebar "New chat") and requires no new state.

## How to work through each phase

For every phase below:

1. Implement the files listed, following the design in the referenced PLAN.md sections.
2. Write the tests listed **alongside** the code, not after (true TDD isn't mandated file-by-file, but tests must exist and pass before you call the phase done — do not defer all testing to the end).
3. Run the **phase gate** (below). All items must pass before moving to the next phase.
4. If a phase gate fails and you cannot fix it after a reasonable effort, stop, write a clear note in your final report about what's broken and why, and continue to the next phase anyway rather than getting stuck — a partially-working app with a documented gap is more useful than no progress. Exception: if Phase 2's gate fails, do not proceed — everything after it depends on basic chat working.

### Universal phase gate (run after every phase, in addition to phase-specific checks)

- `npm run typecheck` — zero errors.
- `npm run lint` — zero errors (warnings are acceptable, don't chase them).
- `npm run test` — all tests pass, including tests written in this phase and all prior phases (no regressions).
- `npm run build` — production build succeeds.

Do not proceed to the next phase if any of these fail.

---

## Phase 1 — Scaffold

**Goal:** project skeleton, dependencies, empty test infrastructure. No app logic yet.

1. Confirm or create the Vite + React + TypeScript + shadcn project per PLAN.md §1 (`npx shadcn@latest init --template vite --preset nova` if not already scaffolded — check first per "Before you start" step 3).
2. Run `npx shadcn@latest info --json` and note the actual `isSrcDir`/`aliases` values. Use these — not assumptions — for every subsequent file path.
3. Install remaining dependencies listed in PLAN.md §1 (router, Dexie, image compression, markdown, etc.) and shadcn components listed there, skipping anything already present.
4. Install and configure the test stack from PLAN.md §8: Vitest, Testing Library, `fake-indexeddb`, `msw`. Create `vitest.setup.ts` importing `fake-indexeddb/auto`. Add `"test": "vitest run"` and `"test:watch": "vitest"` to `package.json`.
5. Create `src/lib/db/schema.ts` with the Dexie schema from MODEL.md (`Conversation`, `Message`, `EndpointConfig`, `RetryFilterConfig` interfaces, the Dexie class, and the `[conversationId+parentId]` compound index). Leave `lib/db/messages.ts`, `conversations.ts`, `settings.ts` as empty modules with only their exported function signatures (no implementation yet) — implementation starts in Phase 2.
6. Set up routing scaffolding: `HashRouter` in `main.tsx`, empty `pages/Home.tsx` and `pages/Conversation.tsx` stubs.

**Phase 1 gate:** universal gate only (no feature tests yet — an empty `npm run test` pass is fine as long as the command itself succeeds).

---

## Phase 2 — Basic chat

**Goal:** a working, non-branching chat client against a real OpenAI-compatible endpoint. This is the first phase that produces a usable app.

Build, per MODEL.md and PLAN.md §3, §7, §7a:

1. `lib/db/conversations.ts` and `lib/db/messages.ts` — linear-only subset: `appendMessage`, `getPathToLeaf`, basic conversation CRUD (create, list, update `activeLeafId`). Full tree operations (edit/regenerate/siblings) come in Phase 3 — don't build them yet, but don't design the schema in a way that blocks them either (the schema from Phase 1 already supports this).
2. `lib/llm/types.ts` and `lib/llm/openai-compatible-client.ts` — the `LlmClient` interface and its fetch/SSE implementation, exactly as described in PLAN.md §3. No retry wrapper yet (Phase 5).
3. `store/settings-store.ts` — zustand store mirroring the active `EndpointConfig`.
4. `components/settings/settings-dialog.tsx` and `endpoint-form.tsx` — Endpoints tab only, per PLAN.md §7a. Other tabs (Retry & Filters, Generation defaults) are added in later phases — build the `Tabs` shell so they can be added without restructuring, but only the Endpoints tab needs to be functional now.
5. `components/chat/conversation-sidebar.tsx` — conversation list + new-chat button + rename/duplicate/delete via `DropdownMenu`, per PLAN.md §7's Sidebar bullet. Duplicate deep-copies the message tree under a new `conversationId` (per PLAN.md §7). Delete is a hard delete with no undo (per PLAN.md §7 — this differs deliberately from message-level delete, which gets undo in Phase 3).
6. `components/chat/message-thread.tsx` and `message-row.tsx` — per PLAN.md §7's `message-row.tsx` bullet: user messages in a `Bubble`, assistant messages as rendered markdown (`react-markdown` + `remark-gfm`) with no bubble, the stats-pill row, and the action row. Branch-switcher chevrons and the Continue button render conditionally (`m.branch`/message having siblings) but can be inert/hidden in this phase since nothing produces siblings yet — don't build the branch-switcher's logic yet (Phase 3), just make sure `message-row.tsx`'s structure has a slot for it. Edit/regenerate/continue actions can be present in the UI but their handlers can be no-ops or omitted until their respective phases — however, **Copy** should be fully functional now (copies the message's raw text to the clipboard), since it doesn't depend on later phases.
7. `components/chat/composer.tsx` — text-only composer per PLAN.md §7's `composer.tsx` bullet (image attachment UI comes in Phase 4, so omit the attach button/thumbnail row and the Vision badge/context-usage ring for now, but keep the rest of the control row: "+" new-conversation button per the resolved-ambiguity rule above, Tools placeholder, Think toggle, model badge below the card).
8. `hooks/use-conversation.ts`, `use-active-branch.ts` (linear-only for now), `use-chat-stream.ts` — wire send → `openai-compatible-client` → append assistant message → update `activeLeafId`, with streaming deltas rendering live.
9. `pages/Home.tsx` (empty state / redirect to latest conversation) and `pages/Conversation.tsx` (renders the thread + composer for the active conversation) — real implementations now.

**Tests** (per PLAN.md §8's table and component-smoke-test list, Phase 2 subset):
- `lib/llm/openai-compatible-client.test.ts` — request shape, SSE parsing, `[DONE]` handling, via `msw`.
- `lib/db/messages.test.ts` — linear append/read only at this point (tree operations tested fully in Phase 3).
- A composer smoke test (typing + send invokes the send flow with the right message).
- A sidebar smoke test covering rename, duplicate, and delete.

**Phase 2 gate (in addition to the universal gate):**
- Manually start a local OpenAI-compatible server if one is available in this environment (e.g. check if `curl -s http://localhost:1234/v1/models` or `curl -s http://localhost:11434/v1/models` responds). If one is reachable, configure it via the Endpoints tab and send one real message end to end, confirming a streamed response renders and the conversation persists across a page reload.
- If no local server is reachable in this environment, skip the live call but still confirm via `npm run dev` (or a quick manual smoke check) that the UI renders, the settings dialog opens and saves an endpoint, and sending a message without a reachable endpoint fails with a visible, non-crashing error state (not a silent hang or a white screen). Note in your final report whether the live-endpoint check was possible.

---

## Phase 3 — Branching, delete/redo, inline edit

**Goal:** full message-tree functionality per MODEL.md's tree operations and PLAN.md §7's Inline edit mode / branch-switcher / Delete-with-undo descriptions.

1. Complete `lib/db/messages.ts`: `getSiblings`, `editMessage` (new sibling, not mutation), `regenerateMessage`, `deleteMessageAndDescendants` (soft-delete subtree, reassign `activeLeafId` if needed), `restoreDeletedSubtree`, `setActiveLeaf`.
2. `components/chat/branch-switcher.tsx` — "< n/m >" control wired to `getSiblings`/`setActiveLeaf`, rendered in `message-row.tsx`'s action row per PLAN.md §7.
3. Inline edit mode in `message-row.tsx` per PLAN.md §7's Inline edit mode bullet exactly: swap to a focused textarea pre-filled with **raw stored text** (never rendered markdown), blue focus ring, "Discard (Esc)" / "Save (⌘Enter)" controls, single `editingId` at thread-view level, save calls `editMessage`. Works on both user and assistant messages.
4. Delete-with-undo: `sonner` toast with an "Undo" action calling `restoreDeletedSubtree`, per PLAN.md §7's last bullet. This is message-level delete — do not confuse with Phase 2's conversation-level hard delete, which stays as-is (no undo).
5. Update `use-active-branch.ts` to the full tree-walking version (no longer linear-only).

**Tests:** full tree-operation coverage in `messages.test.ts` (edit-creates-sibling and doesn't mutate, regenerate creates a sibling under the same parent, delete cascades to descendants and reassigns `activeLeafId` correctly when the active leaf was inside the deleted subtree, restore un-deletes and is idempotent, deleted messages excluded from `getPathToLeaf`/`getSiblings`), plus a branch-switcher component test (renders "n/m", clicking calls `setActiveLeaf` with the correct id).

**Phase 3 gate:** universal gate + manually verify in the running app: send a message, edit a prior user message, confirm a new branch appears and the branch-switcher navigates between the original and edited paths; delete a message and confirm the undo toast restores it.

---

## Phase 4 — Images

**Goal:** multi-image attachments with per-attachment compression, per PLAN.md §6 and §7's composer/File-Preview-dialog description.

1. `lib/image/compress.ts` — thin wrapper around `browser-image-compression`'s `imageCompression()` call, taking `maxWidthOrHeight`/`initialQuality`/`useWebWorker: true` and returning the compressed `File`. This must be the **single** function used both by the real send path and by the File Preview dialog's live preview — do not write two separate compression code paths.
2. Composer: multi-attachment state (array of pending attachments, each with its own file/preview URLs/compression settings), thumbnail row above the textarea, attach `DropdownMenu` ("Attach file" / "Attach image" opening a file picker), drag-and-drop onto the composer, and paste-from-clipboard — all three attachment paths funnel into the same `compress.ts` function. A message can send with images and no text (text becomes optional once at least one attachment is present).
3. `components/chat/image-attachment-preview.tsx` — the per-attachment File Preview `Dialog`: clicking a thumbnail opens it, showing the compressed preview image, two `Slider`s (max dimension 256–4032px, quality 10–100%), debounced ~200ms recompression on slider change, and true original/compressed byte sizes (not an estimate — actually call `compress.ts`). Removal ("x" button) stays separate from opening the preview.
4. `components/settings/generation-form.tsx` — Generation defaults tab per PLAN.md §7a: temperature, max tokens, image compression defaults (max dimension default 1568px, quality default 80%), Think-mode default. Per-attachment sliders in the File Preview dialog initialize from these defaults but only affect that one attachment unless the user also changes the default.
5. Multimodal request building: map `MessageContentPart` image variants to OpenAI's `{type: "image_url", image_url: {url: "data:..."}}` shape in `openai-compatible-client.ts`.
6. Wire the "Vision" capability badge and the composer's Vision-badge visibility (per PLAN.md §7) using a manually-set per-model flag on `EndpointConfig`, since most local servers don't expose vision capability via `/models`.

**Tests:** `compress.test.ts` (dimension/quality respected, non-image files rejected), multimodal request-shape assertions added to `openai-compatible-client.test.ts`.

**Phase 4 gate:** universal gate + manually attach two images to a message in the running app, confirm each has an independent File Preview dialog with a real (non-placeholder) compressed size that changes when you move the sliders, and confirm the network request (check dev tools or a log line) actually sends the compressed bytes, not the originals.

---

## Phase 5 — Retry/regex + continuation

**Goal:** auto-retry subsystem and unconditional prompt continuation, per PLAN.md §4 and §5.

1. `lib/llm/retry.ts` — `streamWithRetry` per PLAN.md §4's signature and behavior exactly: buffers each attempt's text, tests the regex on completion, discards+backs-off+retries on match or timeout, surfaces `status: "error"` with a toast on exhaustion.
2. `components/settings/retry-filter-form.tsx` — Retry & Filters tab per PLAN.md §7a: regex pattern + flags with a live test-against-sample-text `Badge`, max attempts, backoff base, backoff multiplier, per-attempt timeout.
3. `lib/llm/continuation.ts` and `components/chat/continue-button.tsx` — **Continue must be unconditionally available on every assistant message, regardless of `finishReason`** (per PLAN.md §5 — this is not conditional on truncation). Continuation resends the path-to-leaf with the existing assistant text appended as a trailing assistant-role message, and concatenates response deltas onto the same `Message.content` text part in place (not a new sibling).
4. Wire `use-chat-stream.ts` to route all sends, regenerations, and continuations through `streamWithRetry`.

**Tests:** `retry.test.ts` (regex-match retry, timeout retry, exhaustion behavior, backoff timing via Vitest fake timers), `continuation.test.ts` (continuation available regardless of `finishReason`, in-place content extension, not a new node).

**Phase 5 gate:** universal gate + manually configure a regex filter matching a common refusal phrase, trigger a matching response, confirm auto-retry fires and eventually resolves or exhausts with a visible error toast; click Continue on both a truncated and a normally-completed assistant message and confirm both extend the same message in place.

---

## Phase 6 — Deploy + Playwright screenshots

**Goal:** static deployment pipeline and the dual-purpose Playwright suite from PLAN.md §8's Playwright subsection.

1. `.github/workflows/deploy.yml` per PLAN.md §1 and §8: run `npm run test`, then `npm run build`, then deploy `dist/` via `actions/upload-pages-artifact` + `actions/deploy-pages`, triggered on push to `main`. Set `base` in `vite.config.ts` to the repo name if this will be a project page (check `git remote -v` for the repo name; if no remote is configured, use a placeholder comment noting this needs to be set once a remote exists).
2. Install Playwright (`@playwright/test`, `npx playwright install --with-deps chromium`) and build `e2e/` per PLAN.md §8's Playwright subsection: `fixtures.ts` (seeds Dexie with deterministic data via `page.evaluate` against the app's own db module — no live LLM dependency), `screenshots.spec.ts` (the three dual-purpose specs: hero shot, branch navigation, multi-image compression preview — each asserts real UI state *before* taking its screenshot, per PLAN.md's description), `playwright.config.ts` (baseURL pointing at `vite preview`, not `vite dev`).
3. Add small self-contained fixture images under `e2e/fixtures/` for the Playwright specs — do not depend on `public/cat.png` (that was a mockup-era demo asset; PLAN.md explicitly calls for e2e fixtures to be self-contained).
4. Run the Playwright suite, confirm all three specs pass, and confirm `docs/images/screenshot.png`, `docs/images/branching.png`, and `docs/images/compression-preview.png` were generated.
5. Update `README.md`: replace the `<!-- TODO: screenshot ... -->` HTML comments (in the header, and under the Conversation branching and Multi-image input feature sections) with real `<img>` tags pointing at the generated files.
6. Add `"test:e2e": "playwright test"` to `package.json`. Do not add it to the required CI gate in `deploy.yml` — per PLAN.md, this stays a manually-run suite, not a deploy blocker.

**Phase 6 gate:** universal gate + confirm all three Playwright specs pass and produce non-empty PNG files + confirm `README.md`'s screenshot placeholders are replaced with working `<img>` tags + if a GitHub remote exists, confirm the Actions workflow YAML is valid (`actionlint` if available, otherwise a careful manual read) — do not attempt to actually trigger a real deploy unless explicitly asked to push.

---

## Final report

When all phases are complete (or you've stopped early per the "cannot fix after reasonable effort" rule), report:
- Which phases fully passed their gate, and which didn't (with the specific failure).
- Any ambiguity you resolved beyond the one documented above, and what you chose.
- Whether live-endpoint testing (Phase 2, Phase 4, Phase 5 manual checks) was possible in this environment, or had to be skipped.
- The final `git status` — do not commit automatically; leave changes staged or unstaged for review unless explicitly told to commit.
