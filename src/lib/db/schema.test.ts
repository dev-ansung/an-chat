import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db/schema"
import { useLogStore } from "@/store/log-store"

describe("Dexie mutate logging middleware", () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    useLogStore.setState({ entries: [] })
  })

  it("never logs raw base64 image content when a message with an image is written", async () => {
    const hugeBase64 = "a".repeat(50_000)
    await db.messages.add({
      id: "msg-1",
      conversationId: "conv-1",
      parentId: null,
      role: "user",
      content: [{ type: "image", mimeType: "image/png", base64: hugeBase64, width: 10, height: 10 }],
      createdAt: Date.now(),
      status: "complete",
      finishReason: null,
      model: null,
      retryCount: 0,
      deletedAt: null,
    })

    const logged = JSON.stringify(useLogStore.getState().entries)
    expect(logged).not.toContain(hugeBase64)
    expect(logged).toContain("redacted")
  })
})
