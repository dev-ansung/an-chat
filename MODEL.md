# an-chat: Data model (Dexie/IndexedDB)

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
  finishReason: "stop" | "length" | "content_filter" | "aborted" | null; // metadata only - continuation is always available regardless of this value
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
