# TODO

Six follow-up items, approved and planned but not yet implemented (except where noted). Each section below has enough detail to implement without re-deriving the design - file paths, function names, and the reasoning behind each decision are included so a future session doesn't need the original exploration redone.

Run the full gate after each item: `npm run typecheck && npm run lint && npm run test && npm run build`.

---

## 1. Export and Branch-from-here message actions

Currently in `src/components/chat/message-row.tsx`, the Share and Branch-from-here action-row buttons are hardcoded `disabled` with no `onClick` - purely decorative. `MessageRowProps` has no `onExport`/`onBranch` props at all (contrast with `onRegenerate`/`onDelete`, which follow a working `optional callback, disabled={!onX}` pattern already).

**Branch-from-here** - add `forkConversationFromMessage(messageId: string): Promise<Conversation>` to `src/lib/db/conversations.ts`. Model it on the existing `duplicateConversation` in the same file (deep-copies a message tree with id remapping) but narrower:
- Walk `getPathToLeaf(messageId)` (`src/lib/db/messages.ts`) to get just the root→target ancestor chain (not the whole tree).
- Create a new `Conversation` row, title suffixed like `duplicateConversation`'s `"(copy)"` pattern - e.g. `"{title} (branch)"`.
- Copy only that path's messages with remapped ids/parentId (same id-remapping approach `duplicateConversation` already uses).
- Set the new conversation's `activeLeafId` to the mapped copy of `messageId` itself - the forked point becomes the new leaf. No descendants/siblings carried over (per PLAN.md §7: "forks a new conversation rooted at this message").

**Export** - per-message action that renders the conversation's active path up to and including that message as a **Markdown transcript** (confirmed with user: Markdown, not JSON) - e.g. `## User` / `## Assistant` headings per turn, message text below, images noted as a placeholder like `![attached image]` (not base64-inlined, would bloat the file). Trigger a download using the exact Blob/download pattern already in `src/components/settings/log-view.tsx`'s `handleExport`: build the markdown string, `new Blob([markdown], { type: "text/markdown" })`, `URL.createObjectURL`, synthetic `<a download>` click, `URL.revokeObjectURL`. Filename: `an-chat-{conversationTitle-slug}-{timestamp}.md`.

**Wiring**: add `onExport`/`onBranch` optional props to `MessageRowProps`, replace the two hardcoded-disabled `ActionButton`s with real `onClick`s. In `src/pages/Conversation.tsx`, add `handleExport(messageId)` (build path via existing `getPathToLeaf`, render markdown, trigger download) and `handleBranch(messageId)` (call the new fork helper, then `navigate` to the new conversation - same pattern as `handleDuplicate` in `src/components/chat/conversation-sidebar.tsx`).

**Tests**: new `src/lib/db/conversations.test.ts` (none exists yet for this module) covering `forkConversationFromMessage` - only ancestors copied, new conversation's `activeLeafId` points at the forked message, original conversation untouched. Component test in `message-row.test.tsx` for both buttons calling their handlers with the right message id.

---

## 2. Dynamic Send → Regenerate button

When the composer's textarea is empty AND the last message in the active branch is a **user** message with no assistant reply (e.g. the assistant reply was deleted, or item 6 below just ran), the Send button should turn into a Regenerate-style action - same icon/function as the regenerate button, updating live as draft/attachment state changes.

`Composer` (`src/components/chat/composer.tsx`) currently has zero awareness of conversation state (`ComposerProps`: `onSend`, `isStreaming`, `onStop`, `modelName`, `supportsVision` only). Add two optional props: `lastMessageRole?: "user" | "assistant" | "system"` and `onRetryLastMessage?: () => void`. `src/pages/Conversation.tsx` passes `lastMessageRole={branch.at(-1)?.message.role}` - `branch` is already available there via `useActiveBranch`, just not currently threaded down to `Composer`.

Button logic: when `!isStreaming && draft.trim() === "" && attachments.length === 0 && lastMessageRole === "user"`, render `RefreshCwIcon` (already used in `message-row.tsx`) instead of `ArrowUpIcon`, wired to `onRetryLastMessage` instead of `handleSend`. The moment the user types anything or attaches a file, it reverts to normal Send - purely a function of current draft/attachment state, no separate mode to track.

**Important**: the backing logic is **not** `regenerateMessage` from `src/lib/db/messages.ts` - that function explicitly throws if the target isn't an assistant message (`if (original.role !== "assistant") throw ...`). What's actually needed is the second half of `useChatStream.send()` reused directly: append a new assistant message under the existing last **user** message as parent, then stream into it. Add `useChatStream.retryLastMessage({ conversationId, userMessageId, endpoint, retryPolicy })` - extract the shared `appendMessage(..., "assistant", ...)` + `streamInto(...)` tail that `send()` (`src/hooks/use-chat-stream.ts`) already has into a small internal helper both `send` and `retryLastMessage` call, rather than duplicating it.

**Tests**: `composer.test.tsx` - new case rendering with `lastMessageRole="user"` and empty draft, asserting the regenerate icon appears and calls `onRetryLastMessage`; existing tests keep passing since new props are optional.

---

## 3. Remove Tools/Think UI

No tooling or reasoning/"thinking" mode is actually supported by this app - the composer UI implies otherwise and should be removed.

In `src/components/chat/composer.tsx`, delete:
- The disabled "Tools" `Tooltip`/`Button` block (`WandSparklesIcon`).
- The "Think" toggle `Button` block (`LightbulbIcon`, backed by local `thinkEnabled` state).
- The now-unused `WandSparklesIcon`/`LightbulbIcon` imports and the `thinkEnabled`/`setThinkEnabled` state declaration. Confirmed via prior exploration: `thinkEnabled` isn't read anywhere else in the file or passed to `onSend` - fully self-contained removal.

For consistency, also remove the "Think mode default" toggle from `src/components/settings/generation-form.tsx` (it was never actually wired to the composer's `thinkEnabled` to begin with - already inert/dead) and drop `thinkDefault` from `GenerationDefaults`/`DEFAULT_GENERATION_SETTINGS` in `src/store/generation-defaults-store.ts`.

Update PLAN.md's composer/settings sections (§7, §7a) to drop the Think/Tools mentions, since PLAN.md is this repo's authoritative design doc and would otherwise describe UI that no longer exists.

**Tests**: no existing test coverage references Think/Tools by name - no test updates required beyond the removal itself.

---

## 4. Model-selection dropdown next to the Vision badge

With multiple endpoints/models configured, there's currently no way to pick a model for the *current conversation* - it always uses the active endpoint's `defaultModel`.

Add a `DropdownMenu` (reuse the primitive already imported in `composer.tsx` for the Attach menu) between the Vision badge and the spacer in the composer's control row, listing models available for the active endpoint.

**Schema work needed** (`src/lib/db/schema.ts`):
- `EndpointConfig` currently only persists a single `defaultModel` string, no general "available models" list. Add `availableModels?: string[]`, populated from the endpoint-form's existing "Fetch models" call (`resolveModels` in `src/lib/llm/openai-compatible-client.ts` already returns the full model list - currently it's only used to populate the transient `Select` options in `endpoint-form.tsx`, never persisted).
- `Conversation` needs a way to remember the picked model - add `modelOverride?: string | null`.
- Check whether either addition needs a Dexie `version(2)` bump: Dexie only requires a version bump + new `.stores()` call when adding/changing **indexes**, not for new non-indexed optional fields on existing tables - likely a pure TS-level addition, but verify against Dexie's docs/existing `AppDatabase` class before assuming no migration is needed.

**Wiring**: `src/store/settings-store.ts` already exposes `endpoints: EndpointConfig[]` reactively (the full list, not just `activeEndpoint`) - source the dropdown's options from there. `src/pages/Conversation.tsx` resolves the effective model as `conversation?.modelOverride ?? activeEndpoint?.defaultModel`, and passes that (not always `endpoint.defaultModel`) into `send`/`regenerate`/`continueMessage` calls in `use-chat-stream.ts`. `supportsVision` in `Conversation.tsx` (currently hardcoded to check only `activeEndpoint.defaultModel` against `visionModels`) needs to switch to checking the **effective** selected model instead.

Note: `endpoint-form.tsx`'s existing vision-checkbox UI only lets users flag `defaultModel` itself as vision-capable, not arbitrary models in `availableModels` - if per-model vision flagging beyond the default is wanted, that admin UI needs extending too (currently out of this item's minimum scope, but likely to come up once the dropdown exists and users pick non-default models).

**Tests**: `endpoint-form.test.tsx` - add a case confirming `availableModels` round-trips through save if persisted there. New case confirming picking a model updates `Conversation.modelOverride` and subsequent sends use it.

---

## 5. Welcome view, no auto-redirect

`src/pages/Home.tsx` currently auto-navigates to the most recently updated conversation (`conversations[0].id`) the instant `/` loads, if any conversations exist - meaning there's effectively no "nothing selected" state to land on. This should stop: the browser's own URL/history (e.g. a bookmarked `/#/c/:id`, or back/forward) is already the persistence mechanism for "which conversation was I on" - silently jumping elsewhere on a fresh `/` visit is redundant and unwanted.

Changes:
- Delete the `useEffect` in `Home.tsx` that navigates to `conversations[0].id` entirely. Visiting `/` always shows the welcome view now, regardless of whether prior conversations exist.
- Replace the current plain-text empty state (`"No conversation selected. Start a new chat from the sidebar."`) with an actual welcome view: centered content with real hierarchy - a heading (e.g. "an-chat" or a short tagline), a brief one-line description, and a primary "New chat" call-to-action button. The button creates + navigates using `createConversation` from `src/lib/db/conversations.ts` directly (same helper the sidebar's own `handleNewChat` in `conversation-sidebar.tsx` already uses - don't duplicate that logic).
- Keep the distinct loading vs. empty states that already exist (`conversations === undefined` → brief "Loading..." vs `[]` → the new welcome view) - only the empty-state branch's visual changes.

**Tests**: no `Home.test.tsx` exists yet - add one confirming (a) no auto-navigation occurs even when conversations already exist, (b) the welcome view's "New chat" button creates a conversation and navigates to it.

---

## 6. Delete button only on the last message in the branch

Every `MessageRow` currently gets a Delete button wired to `handleDelete(messageId)` → `deleteMessageAndDescendants(messageId)` (`src/lib/db/messages.ts`), regardless of the message's position in the active branch - deleting a message in the middle of a thread doesn't make sense as a user action and should be prevented at the UI level, with the now-unneeded logic in the DB layer simplified.

`deleteMessageAndDescendants`'s `activeLeafId`-reassignment logic (the branch that searches surviving siblings and finds their deepest leaf) exists *only* to handle deleting a non-last message whose deletion orphans the current `activeLeafId`. Once Delete is UI-restricted to the last message, that reassignment always means "the leaf itself is going away" - the replacement is unconditionally `target.parentId`, no sibling search needed.

Changes:
- `src/pages/Conversation.tsx`: pass `onDelete` to `MessageRow` only for the row whose `message.id === branch.at(-1)?.message.id` - a simple id comparison at the render-map call site. Rows without `onDelete` already render the button disabled (existing `disabled={!onDelete}` wiring in `message-row.tsx`), so no further UI change needed there.
- `src/lib/db/messages.ts`: simplify `deleteMessageAndDescendants` - drop the sibling-search branch, replace with an unconditional `target.parentId` reassignment when `activeLeafId` is being deleted. Keep `collectDescendantIds`/soft-delete/undo (`restoreDeletedSubtree`) as-is - only the reassignment branch simplifies.

**Tests**: `src/lib/db/messages.test.ts` has an existing case, `"reassigns activeLeafId to a surviving sibling's deepest leaf when one exists"` (around line 182), that specifically exercises the branch being removed - delete this test outright, that behavior no longer exists. Keep/adapt the parent-fallback sibling test (around line 205) to confirm it still passes with the simplified logic. Add a test confirming Delete only renders enabled on the last row of a multi-message thread.

---

## Verification checklist (once all six are done)

- Export a message, confirm a `.md` file downloads with the expected path formatted as a transcript.
- Branch-from-here, confirm a new conversation appears in the sidebar rooted at that message, original conversation unchanged.
- Delete the last assistant reply, confirm Send becomes a Regenerate icon while the draft is empty, reverts to Send on typing; click it and confirm a new reply streams in under the same user message.
- Confirm Tools/Think no longer appear anywhere in the composer or Generation defaults settings.
- With 2+ endpoints/models configured, confirm the new dropdown lets you pick a model for the current conversation, and the Vision badge reacts to the selected model, not just the endpoint default.
- Reload fresh (no conversation in the URL) - confirm the welcome view appears, not the last conversation; confirm a bookmarked `/#/c/:id` URL still works directly.
- Confirm Delete only appears (enabled) on the last message of a thread.
