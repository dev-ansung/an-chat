import { beforeEach, describe, expect, it } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import { AttachmentPreviewDialog } from "@/components/chat/attachment-preview-dialog"
import { db } from "@/lib/db/schema"
import type { MessageContentPart } from "@/lib/db/schema"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("AttachmentPreviewDialog", () => {
  it("renders image attachment preview", async () => {
    await db.attachmentBlobs.add({
      id: "blob-image",
      kind: "image",
      mimeType: "image/png",
      data: "dGVzdA==",
      refCount: 1,
    })
    const attachment: MessageContentPart = {
      type: "image",
      blobId: "blob-image",
      mimeType: "image/png",
      width: 100,
      height: 100,
    }

    render(<AttachmentPreviewDialog attachment={attachment} onClose={() => {}} />)

    expect(screen.getByText("Image Preview")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /download/i })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByAltText("Attachment preview")).toHaveAttribute(
        "src",
        "data:image/png;base64,dGVzdA=="
      )
    })
  })

  it("renders file attachment preview with content and copy button", async () => {
    await db.attachmentBlobs.add({
      id: "blob-file",
      kind: "file",
      mimeType: "text/x-python",
      data: 'print("hello world")',
      refCount: 1,
    })
    const attachment: MessageContentPart = {
      type: "file",
      blobId: "blob-file",
      name: "script.py",
      mimeType: "text/x-python",
    }

    render(<AttachmentPreviewDialog attachment={attachment} onClose={() => {}} />)

    expect(screen.getByText("script.py")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('print("hello world")')).toBeInTheDocument()
    })

    const copyBtn = screen.getByRole("button", { name: /copy content/i })
    expect(copyBtn).toBeInTheDocument()
  })
})
