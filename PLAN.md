# an-chat: Local LLM Chat Client

## Context

`an-chat` (at `workspaces/an-chat/`) started as just a README describing intended features; this plan covers the full greenfield build.

**Status note**: the repo now also contains a scaffolded Vite+shadcn project (from `npx shadcn@latest init --template vite --preset nova`) and a static, hardcoded UI mockup in `src/App.tsx` (no Dexie, no LLM client, no routing - just JSX with fake data) used to iterate on visual design before real implementation begins. The mockup is likely to be reverted/replaced once implementation starts for real, but the design decisions it settled - the LM Studio-style message layout, stat pills, and action-button set - are captured in §7 below and should carry forward into the real `message-row.tsx` even if the throwaway `App.tsx` itself doesn't.

The goal is a local-first web chat client for talking to local LLM endpoints (LM Studio, Ollama, llama.cpp server, vLLM, etc). Confirmed with the user:
- **Stack**: React + shadcn/ui via Vite, run locally via `npm run dev`.
- **Deployment**: must be deployable as a static site via GitHub Actions to GitHub Pages. This ruled out Next.js in server mode - since the entire architecture is already client-only (IndexedDB, direct browser fetch to the LLM endpoint), a Vite SPA avoids Next.js App Router / static-export mode complexity (`output: "export"`, disabled server features, RSC quirks) for no loss of capability.
- **Endpoint connectivity**: generic OpenAI-compatible chat-completions client (base URL + optional API key), not a per-endpoint custom field-mapping UI. This is decoupled from the app - any OpenAI-compatible server works.
- **CORS**: no server-side proxy (can't run one on GitHub Pages) - direct browser fetch only. Most local LLM servers (LM Studio, Ollama) either allow this by default or have a CORS-enable setting; document that requirement rather than working around it.
- **Persistence**: IndexedDB, fully client-side, no backend database.
- **Retry**: timeout-triggered retry + user-defined regex filter for "unwanted" responses (e.g. refusals), capped attempts with backoff.
- **Scope**: plan the full feature set from the README up front, implemented in phases.

**Note on the README's curl example**: it shows a custom endpoint shape (`POST /api/v1/chat` with `{model, system_prompt, input}`). This conflicts with the "generic OpenAI-compatible" decision the user made during planning. Treat the README example as stale/aspirational - build against the standard OpenAI chat-completions schema (`POST {baseUrl}/chat/completions` with `{model, messages, stream}`), which is what LM Studio, Ollama, llama.cpp, and vLLM actually implement.

## 1. Scaffolding

```bash
cd /Users/an/Development/Sandbox/Claude/workspaces
npx shadcn@latest init --name an-chat --template vite --preset nova
```

This creates the Vite + React + TypeScript app and initializes shadcn/Tailwind in one step. Immediately after, run `npx shadcn@latest info --json` to confirm `isSrcDir` and `aliases` before writing code.

Install a router for the `/c/:conversationId` view:
```bash
npm install react-router-dom
```

Install chat + form/overlay primitives:
```bash
npx shadcn@latest add message-scroller message bubble attachment marker
npx shadcn@latest add button input textarea select dialog sheet tabs
npx shadcn@latest add field input-group form sidebar scroll-area separator
npx shadcn@latest add dropdown-menu tooltip popover sonner badge avatar
```

Other dependencies:
```bash
npm install dexie dexie-react-hooks zustand nanoid browser-image-compression react-markdown remark-gfm
```

Full planned repo structure (adjust `src/` prefix based on `info --json` output; files are grouped by the phase in §9 that introduces them):

```
an-chat/
  .github/
    workflows/
      deploy.yml                          # test -> build -> deploy to Pages (Phase 6)
  public/
    (favicon, static assets - shadcn scaffold default)
  src/
    main.tsx                              # entry point, HashRouter setup (Phase 1)
    App.tsx                               # layout shell: sidebar + <Outlet /> (Phase 1 stub, Phase 2 real layout)
    vite-env.d.ts                         # shadcn/Vite scaffold default

    pages/
      Home.tsx                            # empty state / redirect to latest conversation (Phase 2)
      Conversation.tsx                    # /c/:conversationId thread view (Phase 2)

    components/
      ui/                                 # shadcn-managed primitives, not hand-edited (Phase 1, added to incrementally)
      chat/
        conversation-sidebar.tsx          # conversation list, new-chat (Phase 2) + rename/duplicate/delete (Phase 2, see §7)
        message-thread.tsx                # MessageScroller wiring around the active path (Phase 2)
        message-row.tsx                   # renders one Message: content parts, footer, actions (Phase 2, inline edit mode added Phase 3)
        branch-switcher.tsx               # "< 1/3 >" sibling nav (Phase 3)
        composer.tsx                      # text input + send/stop (Phase 2), + multi-attachment support (Phase 4)
        image-attachment-preview.tsx      # per-attachment thumbnail + File Preview dialog with compression sliders (Phase 4)
        continue-button.tsx               # always available on assistant messages (Phase 5)
      settings/
        settings-dialog.tsx               # Dialog + Tabs shell (Phase 2)
        endpoint-form.tsx                 # base URL / API key / model fields (Phase 2)
        retry-filter-form.tsx             # regex pattern + live tester, backoff config (Phase 5)
        generation-form.tsx               # temperature/max-tokens, image compression defaults, Think default (Phase 4, see §7a)

    lib/
      utils.ts                            # cn() - shadcn scaffold default
      db/
        schema.ts                         # Dexie class + table defs (Phase 1)
        conversations.ts                  # conversation CRUD, incl. duplicate (deep-copies message tree, §7) (Phase 2)
        messages.ts                       # tree ops: append/edit/regenerate/delete/restore/setActiveLeaf (Phase 2 linear subset, Phase 3 full tree)
        messages.test.ts                  # Dexie tree-operation tests via fake-indexeddb (Phase 2 + 3)
        settings.ts                       # EndpointConfig / RetryFilterConfig CRUD (Phase 2 / Phase 5)
      llm/
        types.ts                          # LlmClient interface, request/response shapes (Phase 2)
        openai-compatible-client.ts       # fetch + SSE stream parser, abort/timeout (Phase 2)
        openai-compatible-client.test.ts  # request building + SSE parsing via msw (Phase 2, extended Phase 4 for multimodal)
        retry.ts                          # streamWithRetry: backoff + regex-filter wrapper (Phase 5)
        retry.test.ts                     # regex-match retry, timeout retry, exhaustion (Phase 5)
        continuation.ts                   # continuation request builder, always-available (§5) (Phase 5)
        continuation.test.ts              # in-place content extension, regardless of finishReason (Phase 5)
      image/
        compress.ts                       # thin wrapper around browser-image-compression, shared by send path + File Preview dialog (Phase 4)
        compress.test.ts                  # dimension/quality/rejection behavior (Phase 4)

    hooks/
      use-conversation.ts                 # useLiveQuery wrapper for a single conversation (Phase 2)
      use-active-branch.ts                # derives visible message path from tree + activeLeafId (Phase 2 linear, Phase 3 full)
      use-chat-stream.ts                  # orchestrates send/continue/retry against the LLM client (Phase 2, extended Phase 5)

    store/
      settings-store.ts                   # zustand mirror of active endpoint/retry config (Phase 2)
      ui-store.ts                         # sidebar open/closed, per-conversation streaming state (Phase 2)

  e2e/
    fixtures.ts                           # seeds Dexie with deterministic data for repeatable screenshots (Phase 6)
    fixtures/                             # small checked-in demo images, self-contained (not public/cat.png) (Phase 6)
    screenshots.spec.ts                   # dual-purpose: real assertions + README screenshot capture (Phase 6)
    playwright.config.ts                  # baseURL -> vite preview, output -> docs/images/ (Phase 6)
  docs/
    images/                              # Playwright-generated screenshots referenced by README.md (Phase 6)

  vitest.setup.ts                         # fake-indexeddb/auto import, testing-library matchers (Phase 1)
  vite.config.ts                          # shadcn scaffold default + `base` path for Pages (Phase 6)
  components.json                         # shadcn config - scaffold default
  tsconfig.json                           # scaffold default
  package.json
  README.md                               # existing feature spec
  PLAN.md                                 # this file
```

**GitHub Pages deployment**: use `react-router-dom`'s `HashRouter` (not `BrowserRouter`) so client-side routes like `/c/abc123` work on GitHub Pages without server-side rewrite rules - GitHub Pages serves a single `index.html` with no fallback routing. Set `base` in `vite.config.ts` to the repo name (e.g. `/an-chat/`) if deploying to a project page rather than a user/org root page. Add `.github/workflows/deploy.yml` using `actions/upload-pages-artifact` + `actions/deploy-pages` against the `dist/` build output, triggered on push to main.

## 2. Data model (Dexie/IndexedDB)

Use **Dexie.js** rather than raw IndexedDB - it gives promise-based transactions, declarative schema versioning, and (via `dexie-react-hooks`' `useLiveQuery`) reactive queries without hand-rolling a pub/sub layer. This matters because branching requires compound-index queries (siblings under a parent) that are painful to hand-write correctly against raw IndexedDB, especially with concurrent writes during streaming.

**Tree-based messages**: each message has a `parentId`; a conversation is a tree, branches are just alternate children of the same parent. The conversation stores only `activeLeafId` - the path from root to that leaf (walked via `parentId`) is the currently displayed thread. Edit/regenerate/branch/delete/redo all reduce to two primitives: create a new node, and move the active-leaf pointer.

```ts
// lib/db/schema.ts
interface Conversation {
  id: string; title: string; createdAt: number; updatedAt: number;
  activeLeafId: string | null;
  endpointConfigId: string | null;
  retryFilterId: string | null;
}

type MessageContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string; width: number; height: number };

interface Message {
  id: string; conversationId: string; parentId: string | null;
  role: "system" | "user" | "assistant";
  content: MessageContentPart[];
  createdAt: number;
  status: "complete" | "streaming" | "error" | "aborted";
  finishReason: "stop" | "length" | "content_filter" | "aborted" | null; // "length" enables continuation
  model: string | null;
  retryCount: number;
  deletedAt: number | null;   // soft delete, enables redo
}

interface EndpointConfig {
  id: string; name: string; baseUrl: string; apiKey: string | null;
  defaultModel: string | null; isDefault: boolean;
}

interface RetryFilterConfig {
  id: string; name: string; pattern: string; flags: string;
  maxAttempts: number; backoffBaseMs: number; backoffMultiplier: number;
  timeoutMs: number; isDefault: boolean;
}
```

Dexie schema uses a `[conversationId+parentId]` compound index for fast sibling lookups (needed constantly for the branch-switcher UI). Images are stored as base64 directly in `Message.content` - fine for a local single-user tool; revisit as a separate Blob-keyed table only if payload size becomes a real problem.

Soft-delete (`deletedAt`) rather than hard delete: "redo" = un-soft-delete. UI queries always filter `deletedAt == null`.

**Core tree operations** (`lib/db/messages.ts`): `appendMessage`, `getPathToLeaf`, `getSiblings`, `editMessage` (creates a new sibling, doesn't mutate), `regenerateMessage` (new assistant sibling), `deleteMessageAndDescendants` (soft-delete subtree, reassign `activeLeafId` if needed), `restoreDeletedSubtree`, `setActiveLeaf`.

Design rationale: edit/regenerate create new siblings rather than mutating, matching the ChatGPT tree model - nothing is destructively overwritten, so branch navigation always has real history.

## 3. LLM client

Interface-first so the app never imports `fetch`/SSE parsing directly:

```ts
// lib/llm/types.ts
interface LlmClient {
  streamChatCompletion(
    request: ChatCompletionRequest,
    opts: { signal: AbortSignal }
  ): AsyncGenerator<StreamDelta, void, unknown>;
}
```

`lib/llm/openai-compatible-client.ts` implements this via `fetch` with `POST {baseUrl}/chat/completions`, `Authorization: Bearer {apiKey}` if set, parsing the `text/event-stream` body (`data: ` lines, `[DONE]` sentinel - the standard format LM Studio/Ollama/llama.cpp/vLLM all replicate). Abort via a shared `AbortController` (wired to both the composer's stop button and the retry wrapper). Per-attempt timeout via `setTimeout(() => controller.abort(), timeoutMs)`, cleared on first received chunk.

**Validated against a real remote endpoint**: a standalone throwaway HTML page (outside the app, since built pre-implementation) confirmed this exact request/response shape - `POST {baseUrl}/chat/completions` with `Authorization: Bearer <key>` and `stream: true`, SSE-parsed via `data:`/`[DONE]` - works unmodified against OpenRouter (`https://openrouter.ai/api/v1`, tested with `google/gemma-3-27b-it:free`), not just local servers. This is useful signal: the generic OpenAI-compatible client design doesn't need an OpenRouter-specific branch, and the app is expected to work against hosted routing services as well as LM Studio/Ollama out of the box.

**CORS**: direct client-side fetch only - no proxy, since GitHub Pages is static-only. Local LLM servers on `localhost` generally either allow this by default or expose a CORS-enable flag/setting (e.g. LM Studio's server settings, Ollama's `OLLAMA_ORIGINS`). If a fetch fails with a CORS error, surface a clear, actionable toast telling the user to enable CORS on their server - don't attempt a workaround.

**Endpoint config storage**: `EndpointConfig` rows in the Dexie `endpointConfigs` table (not localStorage), so multiple named endpoints can be saved; a conversation can reference one via `endpointConfigId`, falling back to `isDefault`. `store/settings-store.ts` (zustand) mirrors the active config in memory, hydrated from Dexie.

Settings UI for endpoint config: see §7a.

## 4. Retry / regex-filter subsystem

`lib/llm/retry.ts` wraps any `LlmClient` call - composes with both normal sends and continuation:

```ts
async function* streamWithRetry(
  client: LlmClient, request: ChatCompletionRequest, policy: RetryPolicy,
  onAttemptDiscarded?: (attempt: number, reason: "timeout" | "regex-match" | "error") => void
): AsyncGenerator<StreamDelta>
```

Buffers each attempt's streamed text (still yields deltas live so the user sees generation happen), and on completion tests the regex against the full text. On match (or timeout), discard, backoff (`backoffBaseMs * backoffMultiplier^attempt`), retry up to `maxAttempts`. On exhaustion, surface the last attempt with `status: "error"` and a toast (`sonner`) rather than failing silently.

Config: `RetryFilterConfig` table, global default + optional per-conversation override. Settings UI includes a live "test pattern against sample text" input with a match/no-match `Badge`, since regex mistakes are easy to make blind.

## 5. Prompt continuation

Not a new message node - it extends the existing assistant message in place, since chat-completions APIs have no native "continue" mode. **Always available on any assistant message, not conditional on `finishReason === "length"`** - a user may want to extend a response the model considered complete (`"stop"`) just as much as one that was truncated by `max_tokens`. The Continue action (§7) is therefore an unconditional icon button in every assistant message's action row, not one that appears only for truncated messages.

Mechanism: resend the full path-to-leaf, with the existing assistant text appended as a final `assistant`-role message; the model continues it. Response deltas are string-concatenated onto the same `Message.content` text part (`db.messages.update`), not a sibling - this avoids polluting the tree with synthetic branch points. Goes through `streamWithRetry` like any other generation. `finishReason === "length"` still matters for UX (e.g. auto-suggesting or highlighting Continue when the model was cut off), but it no longer gates whether the action exists.

## 6. Image input

Compression happens client-side in the composer before anything touches IndexedDB or the network - `lib/image/compress.ts`, using `browser-image-compression` (handles EXIF orientation and web-worker offload, reducing implementation risk versus hand-rolled canvas code). Configurable defaults in settings: max dimension (default ~1568px, matching common vision-model tile limits), quality (default 0.8), with an "original/no compression" escape hatch.

**Multiple simultaneous attachments** (validated in the mockup): the composer holds an array of pending attachments, not a single optional one - each independently tracks its own file, preview URLs, and compression settings (`maxDimension`/`quality`). Attachments render as a wrapping row of thumbnails above the textarea; each has its own remove ("x") button. Repeated use of "Attach file"/"Attach image" appends to the array rather than replacing it. A sent message's `MessageContentPart[]` array (§2) naturally already supports multiple `{type: "image", ...}` entries, so no data-model change is needed here - this was purely a composer-UI and pending-attachment-state gap, now closed.

**Per-attachment File Preview dialog** (design AND compression logic both validated end-to-end in the mockup, against a real 522KB demo PNG (`public/cat.png`) - not a mocked estimate): clicking an attachment's thumbnail in the composer opens a `Dialog` titled "File Preview" scoped to *that* attachment - showing its compressed-preview image alongside two `Slider` controls - max dimension (256-4032px) and quality (10-100%) - wired directly to `imageCompression()` from `browser-image-compression` (`maxWidthOrHeight`, `initialQuality`, `useWebWorker: true`), debounced ~200ms after the last slider move so a real compression pass doesn't run on every pixel of drag. The dialog shows true original size, a "compressing..." state while the debounced call is in flight, and the true compressed size/preview once it resolves - this is the actual algorithm the real send path uses, not an approximation, so `lib/image/compress.ts` should be a thin wrapper around the same `imageCompression()` call the mockup already proved out, not a reimplementation. Sliders initialize from the global default (§7a Generation defaults) but only affect the one attachment being previewed unless the user also updates the default. Output format in the mockup is fixed to JPEG (`fileType: "image/jpeg"`) for a consistent size comparison; the real implementation should preserve this as the default but respect the source format for images that benefit from it (e.g. keep PNG for images with transparency) - a nuance not yet handled in the mockup.

Data model: `MessageContentPart` image variant stores `{ mimeType, base64, width, height }`, mapped to OpenAI's `{type: "image_url", image_url: {url: "data:..."}}` shape when building requests.

UI: three ways to attach an image, all funneling into the same compression pipeline - (1) the attach dropdown's "Attach image" item opening a file picker, (2) dragging an image file onto the composer (`onDrop` + `preventDefault` on `onDragOver`), (3) pasting an image from the clipboard while the composer is focused (`onPaste`, reading `event.clipboardData.items`). A message can be sent with an image and no text - text is optional whenever at least one attachment is present. Attached-but-not-yet-sent images preview as a thumbnail (with a small round "x" remove button in the corner) above the textarea in the composer, distinct from the `Attachment`/`AttachmentMedia variant="image"` chips used to render already-sent images inside message history.

## 7. UI structure

Built on the shadcn chat primitives (see `npx shadcn@latest docs message-scroller message bubble attachment marker` for reference) - don't hand-roll scroll containers or bubbles:

- **Sidebar**: `Sidebar` + conversation list (`useLiveQuery` on `conversations` ordered by `updatedAt`), new-chat button. Each row gets a hover-revealed `SidebarMenuAction` ("..." button, `showOnHover`) opening a `DropdownMenu` (design validated in the mockup) with three actions only - **Rename**, **Duplicate**, **Delete** - deliberately excluding Export and "Reveal in Finder" from the LM Studio reference this was modeled on (Export is planned for later, Reveal in Finder doesn't apply to a web app). Rename swaps the row's `SidebarMenuButton` for an inline `Input` (autofocus, commit on Enter/blur, cancel on Escape) rather than a separate dialog. Duplicate clones a conversation (title suffixed "(copy)") and inserts it directly below the source in the list - for the real implementation this means deep-copying the message tree (§2) under a new `conversationId`, not just the `Conversation` row. Delete is destructive-styled (`DropdownMenuItem variant="destructive"`) and removes the row immediately - no confirmation dialog for now, consistent with the app's message-level soft-delete/undo-toast pattern described later in this section rather than a blocking confirm. (Unlike message delete, conversation delete here is a hard delete of the `Conversation` row and its message tree - no undo toast for this one, since undoing a whole-conversation delete would mean keeping soft-deleted conversations around indefinitely; revisit if this turns out to be needed.)
- **Thread view** (`pages/Conversation.tsx`, routed at `/c/:conversationId`): `MessageScrollerProvider autoScroll` → `MessageScroller` → `MessageScrollerViewport` → `MessageScrollerContent`, mapping the active-branch path (from `use-active-branch.ts`, computed via `getPathToLeaf`) into `MessageScrollerItem` + `Message` rows. `align="end"` for user, `"start"` for assistant.
- **`message-row.tsx`** (design validated in the static mockup at `src/App.tsx` - see note below): renders content parts (markdown via `react-markdown`+`remark-gfm` for text, `Attachment` for images).
  - **User messages**: rendered in a `Bubble` (`variant="default"`, `align="end"`) - a colored surface, right-aligned.
  - **Assistant messages**: rendered markdown (`react-markdown`+`remark-gfm`, headers/lists/bold/inline-code styled via targeted Tailwind child selectors, not the `@tailwindcss/typography` plugin - not installed, and one extra dependency isn't worth it for a handful of element styles), no bubble surface, left-aligned, matching LM Studio's own chat UI (model name label above the response text, no background color) - this is a deliberate deviation from generic shadcn chat examples that bubble every message.
  - **Stats row** (assistant only, below the content, above the footer): pill-style badges (`rounded-full bg-muted`) showing generation speed (tok/sec), token count, generation time, and stop reason - one `StatPill` component parameterized by icon + label, sourced from the response metadata the LLM client already captures (tokens/sec and timing from stream deltas, stop reason from `finishReason`).
  - **Action row** (`MessageFooter`, both roles): branch-switcher chevrons + "n/m" counter (assistant only, when siblings exist), then icon-only `ActionButton`s - Regenerate (assistant only), Continue (assistant only, always present - not conditional on `finishReason`, see §5), Share, Branch-from-here (forks a new conversation rooted at this message), Copy, Edit, Delete. Every `ActionButton` wraps its icon in `Tooltip`/`TooltipTrigger`/`TooltipContent` showing the action label on hover (Base UI's `render` prop composition, not `asChild`) - requires `TooltipProvider` wrapping the app root in `main.tsx`. Edit is available on **both** user and assistant messages (editing an assistant message also creates a new branch, same mechanism as editing a user message - see §2's `editMessage`).
  - **Inline edit mode** (design validated in the mockup, `EditMessageForm`): clicking Edit swaps the message's rendered content (bubble/markdown + stats + action row) in place for a focused `InputGroupTextarea` with a blue focus ring, pre-filled with the current text and cursor at the start. Below it: "Discard (Esc)" (secondary button) and "Save (⌘Enter)" (primary button), both also bound as keyboard shortcuts on the textarea (`Escape` discards, `Cmd/Ctrl+Enter` saves). Only one message is editable at a time (single `editingId` piece of state at the thread-view level, not per-message). **Edit always shows raw source, never rendered output** - the textarea is pre-filled from the message's stored raw text (`Message.content`'s text part, e.g. `"# Header\n\ncontent"`), not from anything derived by `ReactMarkdown`; this matters because markdown assistant messages must be editable as markdown, not as their rendered HTML. Saving calls `editMessage` (§2) - which creates a new sibling and reassigns `activeLeafId`, i.e. editing is implemented as branching, not mutation, even though visually it looks like an in-place edit. Discarding just clears the editing state with no DB write.
- **`continue-button.tsx`**: a single icon-only `ActionButton` (`ArrowRightIcon`, tooltip "Continue assistant message") living inline in the action row next to Regenerate - not a separate outline "Continue generating" bar. Always rendered on assistant messages, regardless of `finishReason` (see §5).
- **`composer.tsx`** (design validated in the mockup): a bordered rounded card, not a bare `InputGroup` row. Layout top to bottom:
  1. Pending image-attachment thumbnail(s) (see §6), shown only when present - clicking a thumbnail opens the per-attachment File Preview dialog (compression sliders, see §6) rather than just removing it; removal stays on the small "x" overlay button.
  2. Borderless `InputGroupTextarea` - placeholder invites image-only sends ("Type a message, or just send the image...").
  3. A control row: "+" icon button (new/reset, exact behavior TBD), a "Tools" icon button (placeholder for future tool-calling support), a toggleable "Think" pill button (reasoning-mode toggle, only meaningful for models that support it - greyed out/disabled when the selected model doesn't), a "Vision" capability badge (shown when the selected model supports image input, sourced from the endpoint's model metadata if available, otherwise a manually-set per-model flag in `EndpointConfig`), a spacer, a context-usage ring + percentage (how much of the model's context window the current thread consumes - computed from a token-count estimate over the active-branch path), a vertical `Separator`, the attach `DropdownMenu` (Attach file / Attach image), and a round send button (`ArrowUpIcon`, swaps to a stop icon while streaming).
  4. Below the card: the active model name as a small `Badge`, plus a hint about drag/paste-to-attach.
  - Both role-agnostic and this is later the single place `use-chat-stream.ts` (§3) is wired to.
- **`settings-dialog.tsx`**: as described in §7a below.
- Delete/redo UX: toast with an "Undo" action (`sonner`) calling `restoreDeletedSubtree`, rather than a separate trash UI.

## 7a. Settings surface

One `Dialog` (`settings-dialog.tsx`), opened from the sidebar footer's gear icon, with a `Tabs` shell. Every field below is persisted in Dexie (never `localStorage`) so it survives across devices if the DB is ever synced later, and so `useLiveQuery` can drive the UI reactively. Tabs, in order:

**Endpoints** (`endpoint-form.tsx`, §3) - manages `EndpointConfig` rows:
- Name (free text, for display in the list when multiple endpoints exist).
- Base URL (e.g. `http://localhost:1234/v1`).
- API key (`Input type="password"`, optional - most local servers don't need one).
- Default model (`Select`, populated via a "Fetch models" button hitting `GET {baseUrl}/models`; falls back to free-text entry if the fetch fails or the server doesn't expose that endpoint).
- "Set as default" toggle - the `isDefault` endpoint is what new conversations use unless overridden per-conversation (`Conversation.endpointConfigId`).
- Multiple endpoints can be saved (e.g. one for LM Studio, one for a remote vLLM box) and switched between per-conversation.

**Retry & Filters** (`retry-filter-form.tsx`, §4) - manages `RetryFilterConfig` rows:
- Regex pattern + flags (`Input`), with a live "test against sample text" field showing a match/no-match `Badge` before saving, since a bad regex silently breaks retry rather than erroring loudly.
- Max attempts, backoff base (ms), backoff multiplier, per-attempt timeout (ms) - numeric `Input`s or `InputGroup` with unit suffixes.
- Same default/override pattern as Endpoints: one global default, optional per-conversation override.

**Generation defaults** - not yet tied to a Dexie table of its own; these are per-conversation-overridable generation params that get merged into the `ChatCompletionRequest` (§3) rather than living on `EndpointConfig`:
- Temperature, max tokens (the two universally-supported OpenAI-compatible params) - sliders or numeric inputs.
- Image compression defaults (§6): max dimension (default 1568px) and quality (default 80%), the same two sliders proven out in the mockup's File Preview dialog - this tab is where the *default* lives; the per-attachment dialog only overrides it for one image.
- "Think" mode default (§7's composer control) - whether reasoning mode starts on or off for models that support it. Purely a UI default, not sent to non-reasoning-capable models.

**Not in settings, deliberately:**
- Per-conversation overrides (endpoint, retry filter, generation params) live on the `Conversation` row (§2) and are set from the conversation's own UI (e.g. a per-conversation model picker in the composer), not from the global settings dialog - settings only edits *defaults*.
- Vision-capability flag per model: sourced from endpoint model metadata when available: otherwise a manual toggle stored alongside the model entry in `EndpointConfig`, not a separate settings tab.

## 8. Automated testing strategy

Every feature in the README maps to logic that's isolable from the network and from real IndexedDB, so it should be covered by fast automated tests, not just manual verification against a live model server. Test runner: **Vitest** (native Vite integration, no separate config duplication) + **Testing Library** (`@testing-library/react`) for component tests + `fake-indexeddb` to run Dexie against an in-memory IndexedDB in Node.

```bash
npm install -D vitest @testing-library/react @testing-library/user-event jsdom fake-indexeddb msw
```

- **`fake-indexeddb`**: imported once in a Vitest setup file (`vitest.setup.ts`, via `import "fake-indexeddb/auto"`) so every test file gets a real (in-memory) IndexedDB without touching the browser - this is what makes the Dexie tree operations testable at all.
- **`msw` (Mock Service Worker)**: intercepts `fetch` calls to the fake `baseUrl` in tests, including simulating SSE streaming chunks, timeouts, and malformed/refusal-shaped responses - this is what makes the LLM client, retry, and continuation logic testable without a real LM Studio instance.

Mapping README features → their test layer:

| Feature | What's tested | Where |
|---|---|---|
| Local LLM endpoint config | request built with correct `baseUrl`/headers/model; SSE chunks parsed into `StreamDelta`s in order; `[DONE]` sentinel ends the stream | `lib/llm/openai-compatible-client.test.ts` (msw mocks the endpoint) |
| Prompt continuation | Continue is available on any assistant message regardless of `finishReason` (§5); continuation request appends the existing assistant text as a trailing assistant message; response deltas concatenate onto the same `Message.content`, not a new node | `lib/llm/continuation.test.ts` |
| Image input (compression + base64) | compressed output respects `maxDimension`/quality settings; non-image files rejected; resulting `MessageContentPart` maps to the correct `image_url` data-URI shape in the outgoing request | `lib/image/compress.test.ts`, `lib/llm/openai-compatible-client.test.ts` (multimodal request shape) |
| Chat branching | `editMessage` creates a sibling (not a mutation) and moves `activeLeafId`; `regenerateMessage` creates a new assistant sibling under the same parent; `getSiblings`/`getPathToLeaf` return correct tree slices for a hand-built fixture tree; `setActiveLeaf` updates the conversation pointer | `lib/db/messages.test.ts` (against `fake-indexeddb`) |
| Chat delete/redo | `deleteMessageAndDescendants` soft-deletes the whole subtree and reassigns `activeLeafId` if it was inside the deleted branch; `restoreDeletedSubtree` un-deletes and is idempotent; deleted messages are excluded from `getPathToLeaf`/`getSiblings` | `lib/db/messages.test.ts` |
| Auto-retry on timeout/regex filter | matching regex on a completed response triggers a discard + retry, up to `maxAttempts`, with backoff timing verified via Vitest fake timers; a request that never responds within `timeoutMs` is aborted and retried; exhausting all attempts surfaces `status: "error"` instead of retrying forever | `lib/llm/retry.test.ts` (msw mocks a sequence of bad-then-good responses, and a hanging response for the timeout case) |

Component-level smoke tests (Testing Library, one per phase's key UI surface, not exhaustive):
- Composer: typing + send invokes the chat-stream hook with the right message; attach button surfaces a processing state.
- Branch-switcher: renders "n/m" and calls `setActiveLeaf` with the correct sibling id on click.
- Settings dialog: saving an endpoint form persists an `EndpointConfig` row (via `fake-indexeddb`) and marks it default.

Add `"test": "vitest run"` and `"test:watch": "vitest"` to `package.json`. Wire `npm run test` into the GitHub Actions workflow as a required step before the Pages deploy job (fail the build on test failure, don't deploy broken code).

### Playwright end-to-end tests (dual-purpose: assertions + README screenshots)

Vitest + `fake-indexeddb`/msw cover logic in isolation, but nothing above drives the actual rendered UI in a real browser. A small Playwright suite fills that gap - and, since it's already driving the real UI into specific, meaningful states, the same runs are used to capture the screenshots referenced in `README.md` (the `<!-- TODO: screenshot ... -->` placeholders in the header, Conversation branching, and Multi-image input sections). One suite, two outputs: pass/fail assertions in CI, PNG artifacts for docs.

```bash
npm install -D @playwright/test
npx playwright install --with-deps chromium
```

**Structure** (`e2e/`, separate from `src/**/*.test.ts` so Vitest doesn't try to pick these up):
```
e2e/
  fixtures.ts              # seeds Dexie (via page.evaluate against the app's own db module) with
                            # deterministic conversations/messages/branches for repeatable screenshots -
                            # no dependency on a live LLM endpoint, everything here is pre-seeded data
  screenshots.spec.ts      # the dual-purpose specs described below
  playwright.config.ts     # baseURL -> Vite preview server, screenshot output -> docs/images/
```

Each spec both asserts real UI state *and* saves the exact screenshot README.md references:

- **Hero shot** (`README.md` header): load the app with a seeded multi-message, multi-branch conversation already active; assert the thread renders (message count, sidebar entry visible); `page.screenshot({ path: "docs/images/screenshot.png" })`.
- **Branch navigation** (`README.md` § Conversation branching): seed a message with 3 sibling branches; assert the branch-switcher shows "1/3"; click next twice, assert "3/3" and that the visible message text changed; screenshot the message row with the switcher visible mid-navigation (`docs/images/branching.png`).
- **Multi-image compression preview** (`README.md` § Multi-image input): seed the composer with two pending attachments (small fixture images checked into `e2e/fixtures/`, not `public/cat.png` - keep e2e fixtures self-contained rather than depending on a demo asset that might change); open the File Preview dialog for one; assert the compressed-size readout is populated (i.e. compression actually ran, not just that the dialog opened); drag the quality slider and assert the readout updates; screenshot the open dialog (`docs/images/compression-preview.png`).

Each spec is a real assertion first - if the UI doesn't reach the asserted state, the test fails before the screenshot line ever runs, so a broken screenshot can't silently ship. Screenshots are only overwritten on a full pass, and get committed to `docs/images/` alongside the `README.md` update that references them (not regenerated automatically on every CI run, to avoid noisy diffs from anti-aliasing/font-rendering differences across machines - regenerate manually via `npx playwright test e2e/screenshots.spec.ts` when the UI changes enough to matter).

Add `"test:e2e": "playwright test"` to `package.json`, run against `vite preview` (a production build) rather than `vite dev`, so screenshots reflect what actually ships. Not wired into the required GitHub Actions gate by default (Playwright + browser install is heavier than the Vitest suite) - run locally or as an optional, non-blocking CI job.

## 9. Phasing

1. **Scaffold**: `shadcn init` (Vite template), install primitives + deps + `react-router-dom`, empty Dexie schema/CRUD stubs, `HashRouter` setup. Confirm `info --json` output. Also install and configure Vitest/Testing Library/`fake-indexeddb`/msw (§8) so every subsequent phase writes tests alongside code rather than retrofitting them later.
2. **Basic chat**: `EndpointConfig` + settings dialog shell with Endpoints tab (§7a), streaming OpenAI-compatible client (no retry/continuation), linear (non-branching) message tree, sidebar with conversation list + rename/duplicate/delete (§7), thread view, text-only composer. Usable local chat client at the end of this phase. Tests: `openai-compatible-client.test.ts` (request building + SSE parsing via msw), basic `lib/db/messages.test.ts` (append/read a linear thread), composer smoke test, sidebar rename/duplicate/delete component tests.
3. **Branching + delete/redo**: `editMessage`/`regenerateMessage`/`getSiblings`/`setActiveLeaf`, branch-switcher UI, soft-delete + toast-redo, inline edit mode (§7, both roles). Tests: full tree-operation coverage in `messages.test.ts` (edit-creates-sibling, regenerate, delete-cascades, restore, active-leaf reassignment), branch-switcher component test.
4. **Images**: compression pipeline (`lib/image/compress.ts` wrapping `browser-image-compression`, §6), multi-attachment composer state + File Preview dialog with per-attachment compression sliders, multimodal request building, Generation-defaults settings tab for global compression defaults (§7a). Tests: `compress.test.ts`, multimodal request-shape assertions in `openai-compatible-client.test.ts`.
5. **Retry/regex + continuation**: `RetryFilterConfig` + Retry & Filters settings tab with live tester (§7a), `streamWithRetry` wired into send/regenerate, unconditional continuation button + in-place extension (§5). Tests: `retry.test.ts` (regex-match retry, timeout retry, exhaustion), `continuation.test.ts`.
6. **Deploy**: `.github/workflows/deploy.yml` (run `npm run test`, then build with `npm run build`, deploy `dist/` via `actions/upload-pages-artifact` + `actions/deploy-pages`), set `vite.config.ts` `base` path, verify hash-routed URLs and IndexedDB persistence work correctly on the deployed GitHub Pages URL (not just localhost). Also add the Playwright e2e/screenshot suite (§8) and generate the README's screenshots against the finished UI.

Each phase is runnable/testable locally via `npm run dev` against a real LM Studio or Ollama instance, and via `npm run test` for the automated suite. Deployment (phase 6) can be wired up early (even after phase 1) if the user wants continuous preview deploys instead of a single deploy at the end - the workflow itself doesn't depend on which features are implemented yet, but should run the test suite from the moment it exists.

## Verification

Automated (run via `npm run test`, see §8 for the full feature-to-test mapping):
- Each README feature has corresponding unit/integration tests that run in CI on every push, gating the deploy job.

Manual, end-to-end (against a real local model server, since automated tests mock the network):
- After Phase 2 (Basic chat): start LM Studio (or Ollama) locally, configure its base URL in settings, send a message, confirm streaming tokens render, confirm sidebar rename/duplicate/delete all work, and confirm the conversation persists across a page reload (IndexedDB).
- After Phase 3 (Branching + delete/redo): send a message, edit a prior user message (both roles), confirm a new branch is created and the branch-switcher can navigate between the original and edited paths; delete a message and confirm the toast-undo restores it.
- After Phase 4 (Images): attach multiple images to a single message sent to a vision-capable local model, confirm each attachment's File Preview dialog shows accurate compressed size and adjusts independently, confirm compression actually reduces network payload size, and confirm the model responds referencing the image(s).
- After Phase 5 (Retry/regex + continuation): configure a regex filter that matches a known refusal phrase, force a matching response (e.g. via a provocative prompt), confirm auto-retry fires and eventually surfaces a non-matching response or an exhausted-retries error toast; click Continue on both a truncated and a normally-completed assistant message and confirm both append further generation to the same message in place.
- After Phase 6 (Deploy): confirm the GitHub Action runs successfully on push (tests pass, then deploy), visit the published GitHub Pages URL, verify the hash-routed `/c/:conversationId` path loads correctly on a hard refresh (not just client-side nav), and that a conversation created on the deployed site persists across a reload (IndexedDB works identically to localhost). Also verify a real local LLM endpoint can be reached from the deployed page (cross-origin `https://<user>.github.io` → `http://localhost:1234`) - this is the actual CORS scenario that matters, not local-to-local.
