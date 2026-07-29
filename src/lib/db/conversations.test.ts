import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db/schema"
import {
  createConversation,
  deleteConversation,
  duplicateConversation,
  forkConversationFromMessage,
  getConversation,
} from "@/lib/db/conversations"
import { appendMessage, getPathToLeaf } from "@/lib/db/messages"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("forkConversationFromMessage", () => {
  it("forks a conversation rooted at the specified message", async () => {
    const originalConv = await createConversation("Original Chat")
    const m1 = await appendMessage(originalConv.id, null, "user", [{ type: "text", text: "Hello" }])
    const m2 = await appendMessage(originalConv.id, m1.id, "assistant", [{ type: "text", text: "Hi there" }])
    const m3 = await appendMessage(originalConv.id, m2.id, "user", [{ type: "text", text: "How are you?" }])
    const m4 = await appendMessage(originalConv.id, m3.id, "assistant", [{ type: "text", text: "I am good" }])

    // Update original conversation activeLeafId to m4
    await db.conversations.update(originalConv.id, { activeLeafId: m4.id })

    // Fork from m2
    const forkedConv = await forkConversationFromMessage(m2.id)

    expect(forkedConv.id).not.toBe(originalConv.id)
    expect(forkedConv.title).toBe("Original Chat (branch)")

    // Check forked conversation path
    const forkedPath = await getPathToLeaf(forkedConv.activeLeafId)
    expect(forkedPath).toHaveLength(2)
    expect(forkedPath[0].role).toBe("user")
    expect(forkedPath[0].content).toEqual([{ type: "text", text: "Hello" }])
    expect(forkedPath[1].role).toBe("assistant")
    expect(forkedPath[1].content).toEqual([{ type: "text", text: "Hi there" }])

    // Original conversation should be untouched
    const freshOriginal = await getConversation(originalConv.id)
    expect(freshOriginal?.activeLeafId).toBe(m4.id)

    const originalPath = await getPathToLeaf(freshOriginal?.activeLeafId ?? null)
    expect(originalPath).toHaveLength(4)
  })

  it("throws an error if messageId does not exist", async () => {
    await expect(forkConversationFromMessage("non-existent-id")).rejects.toThrow("Message non-existent-id not found")
  })

  it("shares the same attachment blob instead of copying its bytes", async () => {
    const originalConv = await createConversation("Original Chat")
    const m1 = await appendMessage(originalConv.id, null, "user", [
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
    ])
    const originalBlobId = (m1.content[0] as { blobId: string }).blobId

    const blobBefore = await db.attachmentBlobs.get(originalBlobId)
    expect(blobBefore?.refCount).toBe(1)

    const forkedConv = await forkConversationFromMessage(m1.id)
    const forkedPath = await getPathToLeaf(forkedConv.activeLeafId)
    const forkedBlobId = (forkedPath[0].content[0] as { blobId: string }).blobId

    // Same blob row, not a second physical copy.
    expect(forkedBlobId).toBe(originalBlobId)

    const blobAfter = await db.attachmentBlobs.get(originalBlobId)
    expect(blobAfter?.refCount).toBe(2)

    const allBlobs = await db.attachmentBlobs.toArray()
    expect(allBlobs).toHaveLength(1)
  })
})

describe("duplicateConversation", () => {
  it("shares the same attachment blob instead of copying its bytes", async () => {
    const originalConv = await createConversation("Original Chat")
    const m1 = await appendMessage(originalConv.id, null, "user", [
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
    ])
    const originalBlobId = (m1.content[0] as { blobId: string }).blobId

    const duplicatedConv = await duplicateConversation(originalConv.id)
    const duplicatedMessages = await db.messages.where("conversationId").equals(duplicatedConv.id).toArray()
    const duplicatedBlobId = (duplicatedMessages[0].content[0] as { blobId: string }).blobId

    expect(duplicatedBlobId).toBe(originalBlobId)

    const blobAfter = await db.attachmentBlobs.get(originalBlobId)
    expect(blobAfter?.refCount).toBe(2)

    const allBlobs = await db.attachmentBlobs.toArray()
    expect(allBlobs).toHaveLength(1)
  })
})

describe("deleteConversation - attachment blob GC", () => {
  it("decrements refCount but keeps the blob while another conversation still references it", async () => {
    const originalConv = await createConversation("Original Chat")
    const m1 = await appendMessage(originalConv.id, null, "user", [
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
    ])
    const blobId = (m1.content[0] as { blobId: string }).blobId
    await forkConversationFromMessage(m1.id) // refCount -> 2

    await deleteConversation(originalConv.id)

    const blob = await db.attachmentBlobs.get(blobId)
    expect(blob?.refCount).toBe(1)
  })

  it("deletes the blob once the last referencing conversation is deleted", async () => {
    const originalConv = await createConversation("Original Chat")
    const m1 = await appendMessage(originalConv.id, null, "user", [
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
    ])
    const blobId = (m1.content[0] as { blobId: string }).blobId
    const forkedConv = await forkConversationFromMessage(m1.id) // refCount -> 2

    await deleteConversation(originalConv.id) // refCount -> 1
    await deleteConversation(forkedConv.id) // refCount -> 0, deleted

    const blob = await db.attachmentBlobs.get(blobId)
    expect(blob).toBeUndefined()
  })
})
