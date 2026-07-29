import Dexie from "dexie"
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
    await db.attachmentBlobs.add({
      id: "blob-1",
      kind: "image",
      mimeType: "image/png",
      data: hugeBase64,
      refCount: 1,
    })
    await db.messages.add({
      id: "msg-1",
      conversationId: "conv-1",
      parentId: null,
      role: "user",
      content: [{ type: "image", blobId: "blob-1", mimeType: "image/png", width: 10, height: 10 }],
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

describe("version(2) migration: extracting inline attachments into attachmentBlobs", () => {
  const DB_NAME = "an-chat-migration-test"

  beforeEach(async () => {
    await Dexie.delete(DB_NAME)
  })

  it("rewrites inline image/file content into blob references with refCount 1", async () => {
    // Seed a v1-shaped database directly, bypassing the app's current (v2) schema,
    // to prove the upgrade function correctly migrates pre-existing user data.
    const v1 = new Dexie(DB_NAME)
    v1.version(1).stores({
      conversations: "id, updatedAt",
      messages: "id, conversationId, parentId, [conversationId+parentId], deletedAt",
      endpointConfigs: "id, isDefault",
      retryFilterConfigs: "id, isDefault",
    })
    await v1.open()
    await v1.table("messages").add({
      id: "msg-1",
      conversationId: "conv-1",
      parentId: null,
      role: "user",
      content: [
        { type: "text", text: "hello" },
        { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
        { type: "file", name: "doc.txt", mimeType: "text/plain", text: "file content" },
      ],
      createdAt: Date.now(),
      status: "complete",
      finishReason: null,
      model: null,
      retryCount: 0,
      deletedAt: null,
    })
    v1.close()

    // Re-open the same physical database through the app's real schema (which
    // defines version(1) then version(2) with the upgrade function) to trigger
    // the actual migration path a real user's browser would run.
    const { AppDatabase } = await import("@/lib/db/schema")
    const migrated = new AppDatabase(DB_NAME)
    await migrated.open()

    const message = await migrated.messages.get("msg-1")
    expect(message).toBeDefined()
    expect(message!.content[0]).toEqual({ type: "text", text: "hello" })

    const imagePart = message!.content[1] as { type: "image"; blobId: string; mimeType: string }
    expect(imagePart.type).toBe("image")
    expect(imagePart.blobId).toBeTruthy()
    expect("base64" in imagePart).toBe(false)

    const imageBlob = await migrated.attachmentBlobs.get(imagePart.blobId)
    expect(imageBlob).toEqual({
      id: imagePart.blobId,
      kind: "image",
      mimeType: "image/png",
      data: "dGVzdA==",
      refCount: 1,
    })

    const filePart = message!.content[2] as { type: "file"; blobId: string; name: string; mimeType: string }
    expect(filePart.type).toBe("file")
    expect(filePart.name).toBe("doc.txt")
    expect("text" in filePart).toBe(false)

    const fileBlob = await migrated.attachmentBlobs.get(filePart.blobId)
    expect(fileBlob).toEqual({
      id: filePart.blobId,
      kind: "file",
      mimeType: "text/plain",
      data: "file content",
      refCount: 1,
    })

    migrated.close()
  })
})
