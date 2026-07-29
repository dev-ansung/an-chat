import { beforeEach, describe, expect, it } from "vitest"

import { toChatContent } from "@/lib/llm/to-chat-content"
import { db } from "@/lib/db/schema"
import { appendMessage } from "@/lib/db/messages"
import { createConversation } from "@/lib/db/conversations"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("toChatContent", () => {
  it("returns a plain string for a single text part", async () => {
    const conversation = await createConversation("Test")
    const message = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "hello" }])

    expect(await toChatContent(message.content)).toBe("hello")
  })

  it("resolves a blobId image part to an inline data URI", async () => {
    const conversation = await createConversation("Test")
    const message = await appendMessage(conversation.id, null, "user", [
      { type: "text", text: "look at this" },
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
    ])

    const content = await toChatContent(message.content)
    expect(content).toEqual([
      { type: "text", text: "look at this" },
      { type: "image_url", image_url: { url: "data:image/png;base64,dGVzdA==" } },
    ])
  })

  it("resolves a blobId file part into a fenced text block", async () => {
    const conversation = await createConversation("Test")
    const message = await appendMessage(conversation.id, null, "user", [
      { type: "text", text: "Summarize this" },
      { type: "file", name: "notes.txt", mimeType: "text/plain", text: "line one\nline two" },
    ])

    const content = await toChatContent(message.content)
    expect(content).toEqual([
      { type: "text", text: "Summarize this" },
      { type: "text", text: "[Attached: notes.txt]\n```\nline one\nline two\n```" },
    ])
  })
})
