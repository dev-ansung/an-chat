import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db/schema"
import {
  appendMessage,
  deleteMessageAndDescendants,
  editMessage,
  getPathToLeaf,
  getSiblings,
  regenerateMessage,
  restoreDeletedSubtree,
  setActiveLeaf,
} from "@/lib/db/messages"
import { createConversation } from "@/lib/db/conversations"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("appendMessage / getPathToLeaf (linear)", () => {
  it("appends a message and reads it back", async () => {
    const conversation = await createConversation("Test")
    const message = await appendMessage(conversation.id, null, "user", [
      { type: "text", text: "hello" },
    ])

    expect(message.conversationId).toBe(conversation.id)
    expect(message.parentId).toBeNull()
    expect(message.role).toBe("user")
    expect(message.content).toEqual([{ type: "text", text: "hello" }])
  })

  it("walks a linear chain from leaf to root in order", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])
    const m3 = await appendMessage(conversation.id, m2.id, "user", [{ type: "text", text: "three" }])

    const path = await getPathToLeaf(m3.id)

    expect(path.map((m) => m.id)).toEqual([m1.id, m2.id, m3.id])
  })

  it("returns an empty array for a null leaf id", async () => {
    const path = await getPathToLeaf(null)
    expect(path).toEqual([])
  })

  it("setActiveLeaf updates the conversation's activeLeafId", async () => {
    const conversation = await createConversation("Test")
    const message = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "hi" }])

    await setActiveLeaf(conversation.id, message.id)

    const updated = await db.conversations.get(conversation.id)
    expect(updated?.activeLeafId).toBe(message.id)
  })
})

describe("editMessage", () => {
  it("updates message content in-place without changing message id", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "original" }])

    const edited = await editMessage(m1.id, [{ type: "text", text: "edited" }])

    expect(edited.id).toBe(m1.id)

    const originalReloaded = await db.messages.get(m1.id)
    expect(originalReloaded?.content).toEqual([{ type: "text", text: "edited" }])
  })

  it("preserves subsequent messages after an edited message in the conversation thread", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "first" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "second" }])
    const m3 = await appendMessage(conversation.id, m2.id, "user", [{ type: "text", text: "third" }])
    await setActiveLeaf(conversation.id, m3.id)

    await editMessage(m1.id, [{ type: "text", text: "edited first" }])

    const path = await getPathToLeaf(m3.id)
    expect(path.map((m) => (m.content[0] as { text: string }).text)).toEqual([
      "edited first",
      "second",
      "third",
    ])
  })

  it("preserves image and file attachments when editing text", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [
      { type: "text", text: "original text" },
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
      { type: "file", name: "doc.txt", mimeType: "text/plain", text: "file content" },
    ])
    const originalImagePart = m1.content[1] as { type: "image"; blobId: string }
    const originalFilePart = m1.content[2] as { type: "file"; blobId: string }

    const edited = await editMessage(m1.id, [{ type: "text", text: "new text" }])

    expect(edited.content).toEqual([
      { type: "text", text: "new text" },
      { type: "image", blobId: originalImagePart.blobId, mimeType: "image/png", width: 10, height: 10 },
      { type: "file", blobId: originalFilePart.blobId, name: "doc.txt", mimeType: "text/plain" },
    ])

    // The attachment parts must reference the *same* blob row, not a copy -
    // this is what makes the preservation reference-cheap rather than a byte copy.
    const imageBlob = await db.attachmentBlobs.get(originalImagePart.blobId)
    expect(imageBlob).toEqual({
      id: originalImagePart.blobId,
      kind: "image",
      mimeType: "image/png",
      data: "dGVzdA==",
      refCount: 1,
    })
  })

  it("appendMessage materializes a new image attachment into a blob with refCount 1", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
    ])

    const imagePart = m1.content[0] as { type: "image"; blobId: string }
    expect("base64" in imagePart).toBe(false)

    const blob = await db.attachmentBlobs.get(imagePart.blobId)
    expect(blob).toEqual({
      id: imagePart.blobId,
      kind: "image",
      mimeType: "image/png",
      data: "dGVzdA==",
      refCount: 1,
    })
  })
})

describe("regenerateMessage", () => {
  it("creates a new assistant sibling under the same parent", async () => {
    const conversation = await createConversation("Test")
    const userMsg = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "hi" }])
    const assistantMsg = await appendMessage(conversation.id, userMsg.id, "assistant", [
      { type: "text", text: "hello" },
    ])

    const regenerated = await regenerateMessage(assistantMsg.id)

    expect(regenerated.id).not.toBe(assistantMsg.id)
    expect(regenerated.parentId).toBe(userMsg.id)
    expect(regenerated.role).toBe("assistant")

    const siblings = await getSiblings(assistantMsg.id)
    expect(siblings).toHaveLength(2)
  })

  it("throws when regenerating a user message", async () => {
    const conversation = await createConversation("Test")
    const userMsg = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "hi" }])

    await expect(regenerateMessage(userMsg.id)).rejects.toThrow()
  })
})

describe("getSiblings", () => {
  it("returns all children of a parent, including the message itself", async () => {
    const conversation = await createConversation("Test")
    const root = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "root" }])
    const child1 = await appendMessage(conversation.id, root.id, "assistant", [
      { type: "text", text: "a" },
    ])
    await appendMessage(conversation.id, root.id, "assistant", [{ type: "text", text: "b" }])

    const siblings = await getSiblings(child1.id)
    expect(siblings).toHaveLength(2)
  })

  it("excludes deleted messages", async () => {
    const conversation = await createConversation("Test")
    const root = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "root" }])
    const child1 = await appendMessage(conversation.id, root.id, "assistant", [
      { type: "text", text: "a" },
    ])
    const child2 = await appendMessage(conversation.id, root.id, "assistant", [
      { type: "text", text: "b" },
    ])

    await deleteMessageAndDescendants(child2.id)

    const siblings = await getSiblings(child1.id)
    expect(siblings.map((s) => s.id)).toEqual([child1.id])
  })
})

describe("deleteMessageAndDescendants", () => {
  it("soft-deletes the whole subtree", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])
    const m3 = await appendMessage(conversation.id, m2.id, "user", [{ type: "text", text: "three" }])

    await deleteMessageAndDescendants(m2.id)

    const reloadedM2 = await db.messages.get(m2.id)
    const reloadedM3 = await db.messages.get(m3.id)
    const reloadedM1 = await db.messages.get(m1.id)

    expect(reloadedM2?.deletedAt).not.toBeNull()
    expect(reloadedM3?.deletedAt).not.toBeNull()
    expect(reloadedM1?.deletedAt).toBeNull()
  })

  it("reassigns activeLeafId when the active leaf was inside the deleted subtree", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])
    await setActiveLeaf(conversation.id, m2.id)

    await deleteMessageAndDescendants(m2.id)

    const updatedConversation = await db.conversations.get(conversation.id)
    expect(updatedConversation?.activeLeafId).toBe(m1.id)
  })

  it("does not reassign activeLeafId when the active leaf was outside the deleted subtree", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])
    await setActiveLeaf(conversation.id, m1.id)

    await deleteMessageAndDescendants(m2.id)

    const updatedConversation = await db.conversations.get(conversation.id)
    expect(updatedConversation?.activeLeafId).toBe(m1.id)
  })

  it("excludes deleted messages from getPathToLeaf", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])

    await deleteMessageAndDescendants(m2.id)

    const path = await getPathToLeaf(m2.id)
    expect(path).toEqual([])
  })
})

describe("restoreDeletedSubtree", () => {
  it("un-deletes the whole subtree", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])
    const m3 = await appendMessage(conversation.id, m2.id, "user", [{ type: "text", text: "three" }])

    await deleteMessageAndDescendants(m2.id)
    await restoreDeletedSubtree(m2.id)

    const reloadedM2 = await db.messages.get(m2.id)
    const reloadedM3 = await db.messages.get(m3.id)

    expect(reloadedM2?.deletedAt).toBeNull()
    expect(reloadedM3?.deletedAt).toBeNull()

    const path = await getPathToLeaf(m3.id)
    expect(path.map((m) => m.id)).toEqual([m1.id, m2.id, m3.id])
  })

  it("is idempotent", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])

    await deleteMessageAndDescendants(m2.id)
    await restoreDeletedSubtree(m2.id)
    await restoreDeletedSubtree(m2.id)

    const reloadedM2 = await db.messages.get(m2.id)
    expect(reloadedM2?.deletedAt).toBeNull()
  })

  it("restoring a never-deleted message is a no-op", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])

    await restoreDeletedSubtree(m1.id)

    const reloaded = await db.messages.get(m1.id)
    expect(reloaded?.deletedAt).toBeNull()
  })

  it("restores activeLeafId when deleting the root cleared it entirely", async () => {
    const conversation = await createConversation("Test")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "one" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "two" }])
    await setActiveLeaf(conversation.id, m2.id)

    await deleteMessageAndDescendants(m1.id)
    const clearedConversation = await db.conversations.get(conversation.id)
    expect(clearedConversation?.activeLeafId).toBeNull()

    await restoreDeletedSubtree(m1.id)

    const restoredConversation = await db.conversations.get(conversation.id)
    expect(restoredConversation?.activeLeafId).toBe(m2.id)
  })
})
