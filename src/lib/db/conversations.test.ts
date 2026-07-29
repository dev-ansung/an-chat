import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db/schema"
import { createConversation, forkConversationFromMessage, getConversation } from "@/lib/db/conversations"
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

  it("updates modelOverride on a conversation", async () => {
    const conv = await createConversation("Model Test")
    expect(conv.modelOverride).toBeUndefined()

    await db.conversations.update(conv.id, { modelOverride: "custom-model-1" })

    const updated = await getConversation(conv.id)
    expect(updated?.modelOverride).toBe("custom-model-1")
  })
})
