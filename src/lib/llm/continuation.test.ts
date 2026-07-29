import { beforeEach, describe, expect, it } from "vitest"

import { buildContinuationMessages, getMessageText } from "@/lib/llm/continuation"
import { db } from "@/lib/db/schema"
import { appendMessage, getSiblings, updateMessage } from "@/lib/db/messages"
import { createConversation } from "@/lib/db/conversations"
import type { Message } from "@/lib/db/schema"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

function makeMessage(overrides: Partial<Message>): Message {
  return {
    id: "m",
    conversationId: "c",
    parentId: null,
    role: "user",
    content: [{ type: "text", text: "" }],
    createdAt: 0,
    status: "complete",
    finishReason: null,
    model: null,
    retryCount: 0,
    deletedAt: null,
    ...overrides,
  }
}

describe("buildContinuationMessages", () => {
  it("appends the existing assistant text as a trailing assistant message", () => {
    const path: Message[] = [
      makeMessage({ id: "u1", role: "user", content: [{ type: "text", text: "Tell me a story" }] }),
      makeMessage({
        id: "a1",
        role: "assistant",
        content: [{ type: "text", text: "Once upon a time" }],
      }),
    ]

    const messages = buildContinuationMessages(path)

    expect(messages).toHaveLength(3)
    expect(messages[0]).toEqual({ role: "user", content: "Tell me a story" })
    expect(messages[1]).toEqual({ role: "assistant", content: "Once upon a time" })
    expect(messages[2]).toEqual({ role: "assistant", content: "Once upon a time" })
  })

  it("is available regardless of finishReason (stop)", () => {
    const path: Message[] = [
      makeMessage({ id: "u1", role: "user", content: [{ type: "text", text: "Hi" }] }),
      makeMessage({
        id: "a1",
        role: "assistant",
        content: [{ type: "text", text: "Hello there" }],
        finishReason: "stop",
      }),
    ]

    const messages = buildContinuationMessages(path)
    expect(messages.at(-1)).toEqual({ role: "assistant", content: "Hello there" })
  })

  it("is available regardless of finishReason (length/truncated)", () => {
    const path: Message[] = [
      makeMessage({ id: "u1", role: "user", content: [{ type: "text", text: "Hi" }] }),
      makeMessage({
        id: "a1",
        role: "assistant",
        content: [{ type: "text", text: "Cut off mid-sent" }],
        finishReason: "length",
      }),
    ]

    const messages = buildContinuationMessages(path)
    expect(messages.at(-1)).toEqual({ role: "assistant", content: "Cut off mid-sent" })
  })

  it("does not append a trailing message when the path ends on a user message", () => {
    const path: Message[] = [
      makeMessage({ id: "u1", role: "user", content: [{ type: "text", text: "Hi" }] }),
    ]

    const messages = buildContinuationMessages(path)
    expect(messages).toHaveLength(1)
  })

  it("prepends the conversation system prompt when provided", () => {
    const path: Message[] = [
      makeMessage({ id: "u1", role: "user", content: [{ type: "text", text: "Tell me a story" }] }),
      makeMessage({
        id: "a1",
        role: "assistant",
        content: [{ type: "text", text: "Once upon a time" }],
      }),
    ]

    const messages = buildContinuationMessages(path, "You are a helpful assistant.")

    expect(messages[0]).toEqual({ role: "system", content: "You are a helpful assistant." })
    expect(messages).toHaveLength(4)
    expect(messages.at(-1)).toEqual({ role: "assistant", content: "Once upon a time" })
  })

  it("omits the system message when systemPrompt is blank or not provided", () => {
    const path: Message[] = [
      makeMessage({ id: "u1", role: "user", content: [{ type: "text", text: "Hi" }] }),
    ]

    expect(buildContinuationMessages(path, undefined)[0].role).toBe("user")
    expect(buildContinuationMessages(path, null)[0].role).toBe("user")
    expect(buildContinuationMessages(path, "   ")[0].role).toBe("user")
  })

  it("inlines file attachments as fenced text content alongside a text part", () => {
    const path: Message[] = [
      makeMessage({
        id: "u1",
        role: "user",
        content: [
          { type: "text", text: "Summarize this" },
          { type: "file", name: "notes.txt", mimeType: "text/plain", text: "line one\nline two" },
        ],
      }),
    ]

    const messages = buildContinuationMessages(path)
    expect(messages[0].content).toEqual([
      { type: "text", text: "Summarize this" },
      { type: "text", text: "[Attached: notes.txt]\n```\nline one\nline two\n```" },
    ])
  })
})

describe("getMessageText", () => {
  it("concatenates text parts", () => {
    const message = makeMessage({
      content: [
        { type: "text", text: "Hello " },
        { type: "text", text: "world" },
      ],
    })
    expect(getMessageText(message)).toBe("Hello world")
  })

  it("ignores image parts", () => {
    const message = makeMessage({
      content: [
        { type: "text", text: "caption" },
        { type: "image", mimeType: "image/png", base64: "AAAA", width: 1, height: 1 },
      ],
    })
    expect(getMessageText(message)).toBe("caption")
  })

  it("ignores file parts", () => {
    const message = makeMessage({
      content: [
        { type: "text", text: "caption" },
        { type: "file", name: "a.txt", mimeType: "text/plain", text: "contents" },
      ],
    })
    expect(getMessageText(message)).toBe("caption")
  })
})

describe("continuation extends the message in place", () => {
  it("concatenates onto the same Message.content rather than creating a new sibling", async () => {
    const conversation = await createConversation("Test")
    const userMsg = await appendMessage(conversation.id, null, "user", [
      { type: "text", text: "Tell me a story" },
    ])
    const assistantMsg = await appendMessage(conversation.id, userMsg.id, "assistant", [
      { type: "text", text: "Once upon a time" },
    ])

    const existingText = getMessageText(assistantMsg)
    await updateMessage(assistantMsg.id, {
      content: [{ type: "text", text: existingText + ", there was a dragon." }],
    })

    const reloaded = await db.messages.get(assistantMsg.id)
    expect(reloaded?.content).toEqual([
      { type: "text", text: "Once upon a time, there was a dragon." },
    ])

    const siblings = await getSiblings(assistantMsg.id)
    expect(siblings).toHaveLength(1)
    expect(siblings[0].id).toBe(assistantMsg.id)
  })
})
