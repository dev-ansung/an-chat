# Architecture

An Chat is a client-only React SPA — no backend of its own. It talks directly to a user-configured OpenAI-compatible endpoint from the browser, and persists all state in IndexedDB via Dexie (see `docs/data-model.md`). This doc covers the LLM client, the retry/refusal-filter subsystem, prompt continuation, image input, and the overall UI structure. See `docs/testing.md` for the testing strategy and `docs/contributing.md` for day-to-day conventions.

## Why this shape

- **Deployment**: the app builds to static HTML/CSS/JS and deploys to GitHub Pages (or any static host) via GitHub Actions. Being client-only rules out anything requiring a server process.
- **Endpoint connectivity**: a generic OpenAI-compatible chat-completions client (base URL + optional API key), not a per-provider adapter. Any server implementing `POST {baseUrl}/chat/completions` works without special-casing — this has been validated against LM Studio, Ollama, and OpenRouter.
- **CORS**: since there's no proxy (GitHub Pages can't run one), requests go straight from the browser to the endpoint. Local servers generally need CORS enabled explicitly (LM Studio has a toggle in its server settings; Ollama uses the `OLLAMA_ORIGINS` environment variable). If a request fails with a CORS error, the app surfaces an actionable toast rather than attempting a workaround.
- **Persistence**: IndexedDB via Dexie, fully client-side — see `docs/data-model.md`.

## LLM client

`src/lib/llm/types.ts` defines the interface every LLM interaction goes through, so the rest of the app never touches `fetch`/SSE parsing directly:

```ts
interface LlmClient {
  streamChatCompletion(
    request: ChatCompletionRequest,
    opts: { signal: AbortSignal }
  ): AsyncGenerator<StreamDelta, void, unknown>
}
```

`src/lib/llm/openai-compatible-client.ts` implements this: `POST {baseUrl}/chat/completions`, `Authorization: Bearer {apiKey}` when set, SSE response parsing (`data:` lines, `[DONE]` sentinel — the format LM Studio, Ollama, llama.cpp, and vLLM all use). A few request-shape details worth knowing:

- `stream_options: { include_usage: true }` is always requested, so the response's final chunk carries real token counts — these populate the stats pills on each assistant message (`docs/data-model.md`'s `Message.tokensPerSecond`/`tokenCount`).
- `reasoning_effort: "none"` is sent by default on every request, to keep reasoning-model "thinking" output out of responses unless a caller explicitly opts in via `ChatCompletionRequest.reasoningEffort`. There's no UI for changing this per-request today.
- Abort is wired through a shared `AbortSignal` from both the composer's Stop button and the retry wrapper, so stopping a generation actually cancels the in-flight request rather than just hiding it in the UI.
- Every request/response is logged (`src/lib/logger.ts`) with attachment blob content redacted before it's stored (any write to the `attachmentBlobs` table's `data` field), so the Settings → Logs tab is useful for debugging without retaining megabytes of image data per entry.

Endpoint configuration (`EndpointConfig` rows) lives in Dexie, not `localStorage`, so multiple named endpoints can be saved and switched between. `src/store/settings-store.ts` mirrors the active config in memory, hydrated from Dexie on load.

## Retry / refusal-filter subsystem

`src/lib/llm/retry.ts`'s `streamWithRetry` wraps any `LlmClient` call and composes with both normal sends and continuation. It buffers each attempt's streamed text and tests it against a compiled regex **as each chunk arrives**, not after the stream completes — the moment a match is found, the in-flight request is aborted immediately rather than letting the rest of a doomed response stream in. On a match or a per-attempt timeout, the attempt is discarded, the app waits `backoffBaseMs * backoffMultiplier^attempt`, and retries up to `maxAttempts`. On exhaustion, the last attempt surfaces with `status: "error"` and a toast rather than failing silently.

**The regex is an implementation detail, not something the user writes.** The Retry & Filters settings tab presents this as a plain-text list of "refusal phrases" (e.g. "I'm sorry", "cannot fulfill") with a single "Ignore case" toggle — phrases are escaped and combined into the stored `RetryFilterConfig.pattern`/`flags` automatically. There is no raw regex input anywhere in the UI; if you need a pattern more complex than a literal phrase match, you'd need to write it directly into the Dexie row.

Config: one global default `RetryFilterConfig`, with the schema supporting a per-conversation override via `Conversation.retryFilterId` (see `docs/data-model.md`).

## Prompt continuation

Continuation extends an existing assistant message in place rather than creating a new message node — chat-completions APIs have no native "continue" mode, so the mechanism is to resend the full path-to-leaf with the existing assistant text appended as a trailing assistant-role message, and let the model continue it. Response deltas are string-concatenated onto the same message's content, not a new sibling, so continuation never creates a branch point.

**Continue is unconditionally available on every assistant message**, not gated on `finishReason === "length"` — a user may want to extend a response the model considered complete just as much as one that was cut off by a token limit. It goes through `streamWithRetry` like any other generation.

## Image input

Compression happens client-side before anything touches IndexedDB or the network (`src/lib/image/compress.ts`, a thin wrapper around `browser-image-compression`). The same function backs both the real send path and the per-attachment File Preview dialog's live preview — there's exactly one compression code path, not an approximation in the preview and a separate real implementation for sending. Output format defaults to JPEG but preserves PNG for images that are already PNG (to keep transparency).

The composer holds an array of pending attachments (not a single optional one) — each tracks its own file, preview URLs, and compression settings independently. Three ways to attach: the attach dropdown's file picker, drag-and-drop onto the composer, and paste from the clipboard — all three funnel into the same compression pipeline. A message can be sent with attachments and no text.

Clicking a pending attachment's thumbnail opens a File Preview dialog scoped to that attachment: two sliders (max dimension 256–4032px, quality 10–100%), debounced recompression on slider change, and the true original/compressed byte sizes — a real compression pass, not an estimate. Sliders initialize from the Generation defaults tab's global settings but only affect the one attachment being previewed unless the global default is also changed.

`MessageContentPart`'s image variant (`docs/data-model.md`) maps to OpenAI's `{ type: "image_url", image_url: { url: "data:..." } }` shape when building requests. A `file` content-part variant also exists for non-image text attachments (e.g. code/log files) — these get inlined as fenced text blocks (`` [Attached: name]\n```\n...\n``` ``) rather than sent as a separate content-part type, since most OpenAI-compatible servers don't have a first-class "attached file" concept. Since attachments are stored by `blobId` reference rather than inline (`docs/data-model.md`), building either shape requires resolving the blob's bytes first — `src/lib/llm/to-chat-content.ts`'s `toChatContent` (shared by both the normal send path and continuation) is async for this reason, looking up `attachmentBlobs` before constructing the request.

## UI structure

- **Sidebar** (`conversation-sidebar.tsx`): conversation list ordered by `updatedAt`, a "New chat" button, and a per-row "..." menu with Rename (inline, autofocus), Duplicate (deep-copies the message tree), and Delete (hard delete, no undo — see `docs/data-model.md`'s note on why this differs from message-level delete).
- **Thread view** (`pages/Conversation.tsx`, routed at `/c/:conversationId`): renders the active-branch path (from `use-active-branch.ts`, computed via `getPathToLeaf`) as a scrolling list of message rows. User messages align right in a colored bubble; assistant messages render as markdown, left-aligned, with no bubble surface — closer to a plain chat transcript than a bubble-everything UI.
- **`message-row.tsx`**: below an assistant message's content, a row of stat pills (tokens, generation time, tokens/sec, stop reason) sourced from response metadata. Below that, an action row: branch-switcher chevrons + "n/m" counter when siblings exist, then icon buttons — Regenerate, Continue (unconditional, see above), Export (downloads the path up to that message), Branch from here (forks a new conversation rooted at that message — see `docs/data-model.md`'s `forkConversationFromMessage`), Copy, Edit, Delete. Edit works on both roles and swaps the rendered content for a focused textarea pre-filled with **raw stored text**, never rendered markdown — saving updates the message in place (see `docs/data-model.md`'s note that edit doesn't branch) without triggering a new generation on its own. Delete only appears (enabled) on the last message of the active branch — deleting a message in the middle of a thread isn't exposed as an action.
- **`composer.tsx`**: a bordered card. Top to bottom: pending attachment thumbnails (when present), a borderless textarea, then a control row — attach dropdown ("+"), a Vision capability badge (shown when the selected model is flagged vision-capable in `EndpointConfig.visionModels`), a model-selection dropdown (lists `EndpointConfig.availableModels`; picking one only affects the current browser session — see `docs/data-model.md`'s note on why this isn't persisted), a system-prompt button (opens a dialog to set/clear `Conversation.systemPrompt`), and a Stop/Regenerate/Send button. That last button is dynamic: it shows Send when there's text or attachments to send, but if the draft is empty and the last message in the thread is from the user with no reply yet (e.g. the assistant's reply was deleted), it switches to a Regenerate icon that retries from that user message instead. `Cmd+Enter`/`Ctrl+Enter` sends; plain `Enter` inserts a newline.
- **Settings dialog**: one dialog with four tabs — Endpoints, Retry & Filters, Generation defaults, Logs (below). All settings persist in Dexie, never `localStorage`. Each form tracks its own dirty state and prompts for confirmation before discarding unsaved edits.
- **Logs tab**: a live view over the app's internal event log (`src/lib/logger.ts`/`src/store/log-store.ts`) — request/response lifecycle, DB writes, retry attempts. Useful for debugging against a real endpoint without opening browser devtools. Log entries are capped in both count and per-entry size, and base64 payloads are redacted before storage, specifically to avoid the unbounded-memory-growth failure mode this subsystem once had.

### Settings tabs in detail

**Endpoints**: manages `EndpointConfig` rows — name, base URL, optional API key, a "Fetch models" button that populates the model list from the endpoint's `/models` endpoint, and a default-endpoint toggle. Multiple endpoints can be saved and switched between.

**Retry & Filters**: manages `RetryFilterConfig` — the refusal-phrase list described above, plus max attempts, backoff base/multiplier, and per-attempt timeout.

**Generation defaults**: temperature, max tokens, and the default image-compression settings (max dimension, quality) that seed new attachments' File Preview sliders.
