import { beforeEach, describe, expect, it } from "vitest"
import { renderHook, waitFor } from "@testing-library/react"

import { db } from "@/lib/db/schema"
import { useResolvedAttachment } from "@/hooks/use-resolved-attachment"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("useResolvedAttachment", () => {
  it("resolves a blobId to its stored data", async () => {
    await db.attachmentBlobs.add({
      id: "blob-1",
      kind: "image",
      mimeType: "image/png",
      data: "dGVzdA==",
      refCount: 1,
    })

    const { result } = renderHook(() => useResolvedAttachment("blob-1"))

    await waitFor(() => {
      expect(result.current?.data).toBe("dGVzdA==")
    })
    expect(result.current?.mimeType).toBe("image/png")
  })

  it("returns undefined for a blobId that does not exist", async () => {
    const { result } = renderHook(() => useResolvedAttachment("missing-blob"))

    await waitFor(() => {
      expect(result.current).toBeUndefined()
    })
  })
})
