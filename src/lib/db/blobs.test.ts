import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db/schema"
import {
  decrementBlobRefsAndMaybeDelete,
  incrementBlobRefs,
  materializeContent,
  type PendingContentPart,
} from "@/lib/db/blobs"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("materializeContent", () => {
  it("creates a blob row with refCount 1 for an image part and returns a blobId reference", async () => {
    const parts: PendingContentPart[] = [
      { type: "text", text: "hello" },
      { type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 },
    ]

    const result = await db.transaction("rw", db.attachmentBlobs, async () => materializeContent(db, parts))

    expect(result[0]).toEqual({ type: "text", text: "hello" })
    const imagePart = result[1] as { type: "image"; blobId: string; mimeType: string; width: number; height: number }
    expect(imagePart.type).toBe("image")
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

  it("creates a blob row with refCount 1 for a file part and returns a blobId reference", async () => {
    const parts: PendingContentPart[] = [
      { type: "file", name: "doc.txt", mimeType: "text/plain", text: "file content" },
    ]

    const result = await db.transaction("rw", db.attachmentBlobs, async () => materializeContent(db, parts))

    const filePart = result[0] as { type: "file"; blobId: string; name: string; mimeType: string }
    expect(filePart.name).toBe("doc.txt")
    expect("text" in filePart).toBe(false)

    const blob = await db.attachmentBlobs.get(filePart.blobId)
    expect(blob).toEqual({
      id: filePart.blobId,
      kind: "file",
      mimeType: "text/plain",
      data: "file content",
      refCount: 1,
    })
  })
})

describe("incrementBlobRefs / decrementBlobRefsAndMaybeDelete", () => {
  it("increments refCount for each referenced blob", async () => {
    const [imagePart] = await db.transaction("rw", db.attachmentBlobs, async () =>
      materializeContent(db, [{ type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 }])
    )
    const blobId = (imagePart as { blobId: string }).blobId

    await db.transaction("rw", db.attachmentBlobs, async () => incrementBlobRefs(db, [imagePart]))

    const blob = await db.attachmentBlobs.get(blobId)
    expect(blob?.refCount).toBe(2)
  })

  it("decrements refCount but keeps the blob row while refCount stays above zero", async () => {
    const [imagePart] = await db.transaction("rw", db.attachmentBlobs, async () =>
      materializeContent(db, [{ type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 }])
    )
    const blobId = (imagePart as { blobId: string }).blobId
    await db.transaction("rw", db.attachmentBlobs, async () => incrementBlobRefs(db, [imagePart]))

    await db.transaction("rw", db.attachmentBlobs, async () => decrementBlobRefsAndMaybeDelete(db, [imagePart]))

    const blob = await db.attachmentBlobs.get(blobId)
    expect(blob?.refCount).toBe(1)
  })

  it("deletes the blob row once refCount reaches zero", async () => {
    const [imagePart] = await db.transaction("rw", db.attachmentBlobs, async () =>
      materializeContent(db, [{ type: "image", mimeType: "image/png", base64: "dGVzdA==", width: 10, height: 10 }])
    )
    const blobId = (imagePart as { blobId: string }).blobId

    await db.transaction("rw", db.attachmentBlobs, async () => decrementBlobRefsAndMaybeDelete(db, [imagePart]))

    const blob = await db.attachmentBlobs.get(blobId)
    expect(blob).toBeUndefined()
  })
})
