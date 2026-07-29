# Development Thoughts & Rationale

## Fix Stop Button Response Timer Bug
- When `stop()` was triggered, the `AbortController` aborted the request, but `streamInto` broke out of the streaming loop without updating `message.status` from `"streaming"` to `"aborted"` in IndexedDB.
- Because `message.status` remained `"streaming"`, `MessageRow`'s `useTick` hook continued running indefinitely, updating the elapsed timer even though streaming had halted.
- Fix: In `streamInto` (`use-chat-stream.ts`), when `controller.signal.aborted` is true (or when an `AbortError` is caught), update the message with `status: "aborted"`, `finishReason: "aborted"`, and `generationTimeMs: elapsedMs`. This immediately stops `useTick`, sets `isStreaming` to false, and displays the static final generation time and stop reason.

## Retry & Filters Settings UI Improvements
- Clarified tab purpose with an explanatory banner at the top describing automatic refusal detection and retry logic.
- Fixed confusing empty-pattern state where an empty regex displayed "No match" against sample text with a grey placeholder; updated to explicitly show "No pattern set" when pattern is empty.
- Redesigned match feedback badges to clearly state the action taken (e.g. "Response matched - Will discard & retry" vs "Clean response - No match, response will be accepted").
- Grouped fields logically (Refusal Filter vs Timing & Backoff) with concise descriptive helper copy for every field and a quick preset button for common refusal phrases.

## Immediate Stream Abort on Refusal Match
- Updated `streamWithRetry` in `src/lib/llm/retry.ts` to test the accumulated buffer against the refusal regex as each chunk arrives during streaming, rather than waiting for the entire stream to finish.
- As soon as a match is detected (`regex.test(buffer)`), `controller.abort()` is called immediately to stop the in-flight LLM completion request and trigger the retry backoff sequence without wasting bandwidth or time streaming remaining tokens.

## User-Friendly Refusal Phrase List UI
- Replaced raw regex pattern and flag inputs with a simple, user-friendly phrase list editor and a single "Ignore case" toggle.
- Users can type plain text refusal phrases (e.g., "I'm sorry", "cannot fulfill", "as an AI") without needing to know or write regular expressions.
- Phrases are automatically escaped and combined into regex under the hood, preventing syntax errors from special characters.

## Confirm Discard Unsaved Settings Changes
- Added dirty-state tracking across all Settings forms (`EndpointForm`, `RetryFilterForm`, `GenerationForm`).
- When a user attempts to leave or close the Settings dialog while unsaved edits exist (e.g., clicking outside the dialog on the backdrop or pressing Escape), a confirmation modal prompts the user to either discard changes or keep editing.

## Complete Removal of User-Facing Regex UI
- Completely removed raw regex input fields, technical jargon, and regex labels from the settings UI.
- The UI now exclusively presents refusal matching in terms of plain-text "Refusal phrases" and a clear "Ignore case" toggle. All regex construction and pattern escaping happen seamlessly under the hood.

## System Prompt Defined via AI Icon
- Added `systemPrompt?: string | null` to `Conversation` schema in IndexedDB.
- Made the AI avatar icon in message rows and composer clickable, opening a `SystemPromptDialog` to configure or clear custom system instructions for the conversation.
- Updated `buildRequestMessages` in `use-chat-stream.ts` to prepend the conversation's system prompt as a `{ role: "system", content: systemPrompt }` message when generating completions.

## Cmd+Enter Send Shortcut
- Updated `Composer` keydown handler to require `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) to send messages or trigger retry.
- Plain `Enter` now inserts a newline by default, preventing accidental sends during multi-line prompt drafting.

## Preserve Attachments During Message Edits
- When editing a message, `editMessage` in `src/lib/db/messages.ts` now preserves non-text attachment parts (images and attached files) from the original message if the edit only supplies updated text parts.
- This prevents attached images and files from disappearing from the message content or prompt context when editing a prompt.

## Attachment Preview Modal for Messages
- Added `AttachmentPreviewDialog` component for previewing images and text file attachments in message rows.
- Made image thumbnails and file chips in `MessageRow` interactive with hover effects and eye overlay icons.
- Clicking an image displays a full-size modal preview with image dimensions, copy, and download actions.
- Clicking a file attachment displays a scrollable formatted code/text preview modal with line count, copy, and download actions.

## Message Edits Update History Without Triggering LLM
- Updated `handleSaveEdit` in `src/pages/Conversation.tsx` so editing a message updates the conversation history and active branch in IndexedDB without automatically launching an LLM completion request.
- Users can edit message content in-place and optionally regenerate responses manually when ready.

## In-Place Message Content Updates
- Updated `editMessage` in `src/lib/db/messages.ts` to perform an in-place content update (`db.messages.update`) on the target message record.
- This maintains parent-child links for all subsequent messages in the conversation thread so editing a message never truncates or removes following messages.

## Model Selector Button Placement
- Moved the model selector dropdown button in `src/components/chat/composer.tsx` to display directly between the `Vision` badge and the `System prompt` button.
- Styled the model selector as an explicit, rounded toolbar button with `CpuIcon`, model name, and dropdown arrow.
- Ensured the button displays whenever a model is selected or available models exist.

## Fix Viewport Scroll Jump on Regenerate
- Updated `scrollAnchor` prop in `MessageThread` (`src/components/chat/message-thread.tsx`) to target the last message or streaming message (`index === branch.length - 1 || message.status === "streaming"`), rather than only preceding user messages.
- Removed `[content-visibility:auto]` and `[contain-intrinsic-size:auto_10rem]` layout containment from `MessageScrollerItem` (`src/components/ui/message-scroller.tsx`) to prevent intrinsic size estimation shifts from jerking the scroll viewport upward when an assistant message collapses or streams.

## Default Disabled Thinking Signal (reasoning_effort: "none")
- Updated `OpenAiCompatibleClient` in `src/lib/llm/openai-compatible-client.ts` to include `"reasoning_effort": "none"` in chat completion request payloads by default.
- Disables automatic thinking/reasoning blocks on reasoning models (e.g. Qwen 3.5, DeepSeek R1, o1/o3-mini in LM Studio/Ollama/vLLM) while allowing `reasoningEffort` to be configured or enabled in the future.

## Codebase Refactoring Opportunities: Benefits, Risks & Trade-offs
- Component Decomposition: Split monolithic components (`composer.tsx`, `message-row.tsx`, `retry-filter-form.tsx`) into focused custom hooks (`useComposerAttachments`) and sub-components (`MessageAttachmentGrid`, `MessageContentMarkdown`, `RefusalPhraseListEditor`).
  - Concrete Benefit: Reduces re-render scope on prompt keystrokes from 477 lines down to the input textarea; enables isolated unit testing for image compression and refusal filters without deep DOM mocks.
  - Risk: Prop drilling or missing prop passing during refactoring can break transient UI states (e.g. active image compression status or inline edit forms).
  - Trade-off: Increases file count from 3 large files to ~8 modular files, slightly increasing component indirection.
- Decouple Streaming from IndexedDB: Separate raw LLM completion stream event handling from direct database mutations in `use-chat-stream.ts`.
  - Concrete Benefit: Reduces test execution time for streaming & retry backoff tests from seconds (using FakeIndexedDB) to milliseconds via pure in-memory stream mocks.
  - Risk: Race conditions or dropped delta tokens if stream callbacks (`onDelta`, `onDone`) are not properly synchronized with async IndexedDB writes.
  - Trade-off: Adds an event dispatcher callback layer, slightly increasing total lines of orchestration code.
- Memory Safety (Blob URL Revocation): Add `URL.revokeObjectURL` calls when draft image attachments are sent, cleared, or when components unmount.
  - Concrete Benefit: Prevents progressive RAM accumulation (which can reach hundreds of MBs during long sessions with multiple high-res image uploads).
  - Risk: Revoking an Object URL before an `<img>` tag finishes rendering or decoding will cause a broken image fallback in the UI.
  - Trade-off: Requires strict lifecycle tracking (revoking only on explicit removal, successful message send, or unmount).
- IndexedDB Query Performance: Replace in-memory array filtering (`.toArray()`) in `getPathToLeaf` and `collectDescendantIds` with indexed Dexie queries (`[conversationId+parentId]`).
  - Concrete Benefit: Cuts initial conversation load time on large databases by changing thread fetch complexity from $O(N)$ (all messages in DB) to $O(k)$ (only $k$ active branch messages).
  - Risk: Schema version upgrades in Dexie can cause data corruption or data loss if migration versioning is misconfigured.
  - Trade-off: Requires adding versioned Dexie schema migration scripts and dedicated IndexedDB migration test coverage.
- Settings Store Consolidation: Unify fragmented Zustand settings stores (`settings-store`, `retry-filter-store`, `generation-defaults-store`) into a single store.
  - Concrete Benefit: Provides a unified JSON format for settings backup/export and removes duplicate subscriber hooks across forms and pages.
  - Risk: Broad state updates in a monolithic store can trigger cascading re-renders across unrelated UI components if component selectors are omitted.
  - Trade-off: Requires writing granular selector hooks (e.g., `useSettingsStore(s => s.activeEndpoint)`) rather than subscribing to the entire store object.

## System Log & History Preservation on Image Requests
- Updated `regenerate` and `continueMessage` in `src/hooks/use-chat-stream.ts` to fetch conversation state (`getConversation`) and pass `conversation.systemPrompt` to `buildRequestMessages` and `buildContinuationMessages`.
- Updated `buildContinuationMessages` in `src/lib/llm/continuation.ts` to prepend the conversation's system prompt message (`role: "system"`) when defined.
- Added `sanitizeLogPayload` in `src/lib/llm/openai-compatible-client.ts` to summarize base64 image data URLs in system log detail objects (e.g. `[image/png data: 184920 chars]`). This prevents megabyte-long base64 dumps from corrupting or truncating the log entry detail view, ensuring system instructions, conversation history, and user prompts display completely in the Settings log view.






