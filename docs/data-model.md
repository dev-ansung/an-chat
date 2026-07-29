# Data model

An Chat persists everything in the browser via [Dexie](https://dexie.org), a wrapper over IndexedDB. There is no backend database — the schema below, defined in `src/lib/db/schema.ts`, is the single source of truth for what gets stored.

## Why Dexie over raw IndexedDB

Dexie gives promise-based transactions, declarative schema versioning, and — via `dexie-react-hooks`'s `useLiveQuery` — reactive queries without hand-rolling a pub/sub layer. This matters most for branching, which needs compound-index queries (siblings under a parent) that are error-prone to write correctly against raw IndexedDB, especially with concurrent writes during streaming.

## Tree-structured conversations

Each message has a `parentId`; a conversation is a tree, and branches are simply alternate children of the same parent. The `Conversation` row stores only `activeLeafId` — the path from root to that leaf, walked via `parentId`, is the currently displayed thread. Regenerating, branching, deleting, and restoring a message reduce to two primitives: create a new node, and move the active-leaf pointer — nothing is destructively overwritten, so every branch remains navigable history. Editing a message is the one exception: it updates content in place rather than forking (see `editMessage` below).

Images and file attachments are stored in a separate `attachmentBlobs` table, referenced from `Message.content` by `blobId` rather than inlined. Each blob row carries a `refCount`: forking or duplicating a conversation shares the same blob row (incrementing `refCount`) instead of copying its bytes, and `deleteConversation` decrements/garbage-collects blobs it no longer references. This was originally inline base64/text on `Message.content` directly; it was migrated out (Dexie `version(2)`, see `src/lib/db/schema.ts`) once fork/duplicate's byte-for-byte copying of attachments on every branch was identified as unbounded storage growth.

Deletion is soft (`Message.deletedAt`): "undo" is un-soft-deleting. Every query that reads message history filters `deletedAt == null`.

## Schema

```ts
interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  activeLeafId: string | null
  endpointConfigId: string | null
  retryFilterId: string | null
  systemPrompt?: string | null
}

type MessageContentPart =
  | { type: "text"; text: string }
  | { type: "image"; blobId: string; mimeType: string; width: number; height: number }
  | { type: "file"; blobId: string; name: string; mimeType: string }

type MessageRole = "system" | "user" | "assistant"
type MessageStatus = "complete" | "streaming" | "error" | "aborted"
type FinishReason = "stop" | "length" | "content_filter" | "aborted" | null

interface Message {
  id: string
  conversationId: string
  parentId: string | null
  role: MessageRole
  content: MessageContentPart[]
  createdAt: number
  status: MessageStatus
  finishReason: FinishReason
  model: string | null
  retryCount: number
  deletedAt: number | null       // soft delete, enables undo
  tokensPerSecond?: number | null
  tokenCount?: number | null
  generationTimeMs?: number | null
}

interface EndpointConfig {
  id: string
  name: string
  baseUrl: string
  apiKey: string | null
  defaultModel: string | null
  isDefault: boolean
  visionModels?: string[]       // model names manually flagged as vision-capable
  availableModels?: string[]    // full model list fetched from the endpoint
}

interface RetryFilterConfig {
  id: string
  name: string
  pattern: string               // compiled regex - see docs/architecture.md's retry section
  flags: string
  maxAttempts: number
  backoffBaseMs: number
  backoffMultiplier: number
  timeoutMs: number
  isDefault: boolean
}

interface AttachmentBlob {
  id: string
  kind: "image" | "file"
  mimeType: string
  data: string                  // base64 for images, raw text for files
  refCount: number               // messages across all conversations referencing this blob
}
```

Field notes:

- `Message.tokensPerSecond`, `tokenCount`, and `generationTimeMs` back the stats pills shown under each assistant message; they're populated from response metadata once generation completes and are optional because older messages (or errored/aborted ones) may not have them.
- `EndpointConfig.availableModels` holds the full model list from the endpoint's `/models` fetch; `defaultModel` is which one new conversations use unless overridden. A model picked in the composer for the *current* conversation is intentionally **not** persisted here or anywhere in Dexie — it's in-memory UI state that resets to the endpoint's `defaultModel` on reload. This was tried as a persisted `Conversation.modelOverride` field and deliberately reverted; don't reintroduce it without a specific reason to make the choice sticky again.
- `Conversation.systemPrompt` is optional per-conversation custom system instructions, set via the composer's system-prompt dialog.
- `RetryFilterConfig.pattern`/`flags` are still a compiled regex under the hood, but the settings UI no longer exposes raw regex to the user — see `docs/architecture.md`.
- `AttachmentBlob.refCount` is incremented whenever a message referencing that blob is created (a genuinely new attachment) or copied by reference (fork/duplicate); it's decremented only on conversation hard-delete (`deleteConversation`), and the blob row is removed once it hits zero. Soft-deleting a message (or a whole subtree) never touches `refCount` — the attachment is still reachable via undo, same as the message itself.

Dexie's current version (`AppDatabase` in `schema.ts`, now `version(2)`) uses a `[conversationId+parentId]` compound index on `messages`, which is what makes sibling lookups (needed constantly by the branch-switcher) fast. `version(2)`'s upgrade function migrates any `version(1)`-era rows with inline base64/text content into `attachmentBlobs`, rewriting `Message.content` to `blobId` references in the same pass.

## Core tree operations

All defined in `src/lib/db/messages.ts`:

| Function | Behavior |
|---|---|
| `appendMessage` | Adds a new message as a child of `parentId`. |
| `getPathToLeaf` | Walks `parentId` pointers from a given leaf back to the root; returns the full ancestor chain, root-first. |
| `getSiblings` | Returns all non-deleted children of a message's parent, for the branch-switcher. |
| `findDeepestLeaf` | Walks forward from a message through its last (most recent) child at each level, returning the deepest leaf under it — used when switching branches, so navigating to a sibling lands on wherever that branch was last left off, not always at its root. |
| `editMessage` | Updates a message's content **in place** (does not create a new sibling or branch point) so editing never truncates or disconnects later messages in the thread. Preserves any non-text attachment parts (images, files) from the original if the edit only supplies new text. Saving an edit never triggers a new LLM generation on its own — regenerate separately if you want a new reply. |
| `regenerateMessage` | Creates a new assistant sibling under the same parent as the message being regenerated. |
| `deleteMessageAndDescendants` | Soft-deletes a message and its whole subtree. If the deleted subtree contained the active leaf, reassigns `activeLeafId` to the deleted message's parent. (Delete is only ever exposed in the UI on the last message of a thread, so there's no sibling-branch case to reassign into.) |
| `restoreDeletedSubtree` | Un-deletes a previously soft-deleted subtree (the "undo" toast action). Idempotent. |
| `setActiveLeaf` | Moves the conversation's active-leaf pointer directly (used by the branch-switcher). |
| `updateMessage` | Generic partial update, used for in-place edits (streaming content, stats) that don't need new-sibling semantics. |

Design rationale: regenerate creates a new sibling rather than mutating, so branch navigation always has real history to switch between and nothing is silently lost when you regenerate a reply. Edit is the exception — it mutates in place, on the reasoning that editing text shouldn't fork the thread or disconnect everything that came after it; if you want branching behavior when changing a prompt, regenerate after editing rather than relying on edit itself to fork.

## Conversation-level operations

Defined in `src/lib/db/conversations.ts`:

- `createConversation`, `listConversations`, `getConversation`, `updateConversation`, `renameConversation` — basic CRUD.
- `duplicateConversation` — deep-copies an entire conversation's message tree under a new `conversationId`, remapping every message's `id`/`parentId`. Attachments are **not** byte-copied: duplicated messages reference the same `attachmentBlobs` row as the original, with `refCount` incremented accordingly. Used by the sidebar's "Duplicate" action.
- `deleteConversation` — a hard delete of the conversation row and its entire message tree. No undo, unlike message-level delete — deliberately, since keeping soft-deleted whole conversations around indefinitely wasn't worth the complexity. Also decrements the `refCount` of every attachment blob referenced by the conversation's messages, deleting any blob that reaches zero.
- `forkConversationFromMessage` — creates a **new** conversation containing only the ancestor path from root up to a given message (not the whole tree, and not any siblings/descendants past that point). Same blob-reference-sharing as `duplicateConversation`, not a byte copy. Backs the message action row's "Branch from here."
