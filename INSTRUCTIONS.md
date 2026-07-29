# Execution instructions for an-chat: TODO.md follow-ups

You are implementing the six items in `TODO.md`, unattended. There is no human available to answer questions mid-task — resolve ambiguity using the rules in this file and the detail already written into `TODO.md`, make the most conservative reasonable choice consistent with the app's existing patterns, note what you chose and why in your final report, and keep moving. Do not stop to ask for confirmation between items.

## Before you start

1. **Read `TODO.md` in full.** It contains six items, each with file paths, function names, and the reasoning behind the design already worked out - this file tells you *how to execute* that list, in what order, and how to know when each item is actually done. `TODO.md` tells you *what to build*; also read `PLAN.md` and `MODEL.md` for the app's overall architecture and data model where `TODO.md` references them (e.g. PLAN.md §7 for action-row/composer conventions).
2. **This is a mature, working app, not a greenfield build.** All prior phases are shipped and deployed (see `git log` - the app has a real commit history of incremental fixes and features). Read the actual current state of every file you're about to touch before changing it - do not assume any file matches what an older doc (including `PLAN.md`) describes if the code itself has since diverged. The code is the source of truth; `PLAN.md`/`MODEL.md`/`TODO.md` are references, not guarantees.
3. **Check current repo state before assuming a clean slate.** Run `git status` and `git log --oneline -10`. The working tree should be clean when you start (verify with `git status`) - if it isn't, stop and investigate before making changes, since uncommitted work from a prior session may be present.
4. **A GitHub remote is configured** (`origin` → `dev-ansung/an-chat`, confirm with `git remote -v`). Do not push unless explicitly asked to - this file's instructions cover implementing and committing locally, not deploying.

## How to work through each item

For each of the six items in `TODO.md`:

1. Re-read that item's section in `TODO.md` in full before starting - it already contains the design decisions, exact file paths, and function signatures needed; don't re-derive them from scratch.
2. Implement the files it names, following the existing code's conventions (component structure, prop-naming patterns like `onX`/`disabled={!onX}`, test file layout) rather than inventing new ones.
3. Write the tests it lists **alongside** the code, not after - tests must exist and pass before you call the item done.
4. Run the **item gate** (below). All checks must pass before moving to the next item.
5. If an item's gate fails and you cannot fix it after a reasonable effort, stop, write a clear note in your final report about what's broken and why, and continue to the next item anyway rather than getting stuck - a partially-working app with a documented gap is more useful than no progress. No single item blocks the others; they are independent (unlike the original phased build, nothing here has a hard sequencing dependency, though implementing them in `TODO.md`'s listed order is reasonable since item 6 - restricting Delete to the last message - directly enables item 2's "last message is a user message with no reply" scenario).

### Universal item gate (run after every item, in addition to item-specific checks)

- `npm run typecheck` — zero errors.
- `npm run lint` — zero errors (warnings are acceptable, don't chase them).
- `npm run test` — all tests pass, including tests written for this item and all prior items (no regressions).
- `npm run build` — production build succeeds. Note: `npm run build` runs `tsc -b` (project-reference build), which has caught type errors that plain `npm run typecheck` (bare `tsc --noEmit`) missed at least once before in this codebase - do not treat a clean `typecheck` alone as sufficient, always also confirm `build` succeeds.

Do not proceed to the next item if any of these fail.

---

## Item 1 — Export and Branch-from-here

Implement per `TODO.md`'s "1. Export and Branch-from-here message actions" section in full: `forkConversationFromMessage` in `src/lib/db/conversations.ts`, Markdown-transcript export using the `log-view.tsx` Blob/download pattern, and wiring both into `message-row.tsx`'s `MessageRowProps` + `Conversation.tsx`.

**Item gate:** universal gate + manually verify in the running app: click Export on a message, confirm a `.md` file downloads with a readable transcript of the path up to that message; click Branch-from-here, confirm a new conversation appears in the sidebar containing only the ancestor path up to that message, and the original conversation is unaffected.

---

## Item 2 — Dynamic Send → Regenerate button

Implement per `TODO.md`'s "2. Dynamic Send → Regenerate button" section: new optional `Composer` props (`lastMessageRole`, `onRetryLastMessage`), the icon/behavior swap logic, and `useChatStream.retryLastMessage` (extracting the shared `appendMessage` + `streamInto` tail from `send()` rather than duplicating it - read `send()`'s current implementation first, don't assume its shape from `TODO.md`'s summary alone).

**Item gate:** universal gate + manually verify: delete the last assistant reply in a thread (requires item 6 to be done first, or manually testing via a thread where the last message happens to be from the user), confirm the Send button becomes a Regenerate icon while the draft is empty, reverts to Send the moment you type, and clicking it while empty streams a new reply in under the same user message.

---

## Item 3 — Remove Tools/Think UI

Implement per `TODO.md`'s "3. Remove Tools/Think UI" section: delete the Tools/Think blocks and their state from `composer.tsx`, remove the dead "Think mode default" toggle from `generation-form.tsx` and `thinkDefault` from the generation-defaults store, update PLAN.md §7/§7a to stop describing UI that no longer exists.

**Item gate:** universal gate + manually verify: Tools and Think no longer appear anywhere in the composer or in Settings → Generation defaults.

---

## Item 4 — Model-selection dropdown next to Vision badge

Implement per `TODO.md`'s "4. Model-selection dropdown next to the Vision badge" section: `EndpointConfig.availableModels` and `Conversation.modelOverride` additions to `src/lib/db/schema.ts` (check Dexie's docs or existing `AppDatabase.version(1)` pattern to determine whether a version bump is actually required for new optional non-indexed fields before assuming one is or isn't needed - don't guess), populate `availableModels` from the endpoint-form's existing "Fetch models" flow, and the dropdown itself in `composer.tsx` sourced from `useSettingsStore`'s already-available `endpoints` list.

**Item gate:** universal gate + manually verify with 2+ endpoints/models configured: the dropdown lets you pick a model for the current conversation, sends subsequently use that model, and the Vision badge reflects the selected model's vision capability, not just the endpoint's default.

---

## Item 5 — Welcome view, no auto-redirect

Implement per `TODO.md`'s "5. Welcome view, no auto-redirect" section: delete `Home.tsx`'s auto-navigate-to-most-recent-conversation `useEffect` entirely, replace the plain-text empty state with a real welcome view (heading, one-line description, primary "New chat" CTA reusing `createConversation`).

**Item gate:** universal gate + manually verify: reload the app with no conversation in the URL, confirm the welcome view appears (not a jump to the last conversation) even when conversations already exist; confirm a bookmarked `/#/c/:id` URL still loads that conversation directly.

---

## Item 6 — Delete only on the last message in the branch

Implement per `TODO.md`'s "6. Delete button only on the last message in the branch" section: restrict `onDelete` wiring in `Conversation.tsx` to the last message in `branch`, simplify `deleteMessageAndDescendants` in `src/lib/db/messages.ts` to drop the now-unreachable sibling-search reassignment branch (unconditional `target.parentId` fallback instead).

**Item gate:** universal gate + manually verify: Delete only appears (enabled) on the last message of a multi-message thread, and is absent/disabled on earlier messages. Confirm the specific existing test `"reassigns activeLeafId to a surviving sibling's deepest leaf when one exists"` in `src/lib/db/messages.test.ts` was deleted (per `TODO.md`'s instruction - that behavior no longer exists) rather than left in place and failing or vacuously passing.

---

## Final report

When all six items are complete (or you've stopped early on one per the "cannot fix after reasonable effort" rule), report:
- Which items fully passed their gate, and which didn't (with the specific failure).
- Any ambiguity you resolved beyond what's already documented in `TODO.md`, and what you chose.
- Whether manual live-app verification was possible for each item's gate, or had to be skipped and why.
- The final `git status` and `git log --oneline -10` — do not push automatically; leave commits local for review unless explicitly told to push. Commit each item separately (matching this repo's existing commit-per-fix history) rather than one large combined commit, unless told otherwise.
