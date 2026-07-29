import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import { AttachmentPreviewDialog } from "@/components/chat/attachment-preview-dialog"
import type { MessageContentPart } from "@/lib/db/schema"

describe("AttachmentPreviewDialog", () => {
  it("renders image attachment preview", () => {
    const attachment: MessageContentPart = {
      type: "image",
      mimeType: "image/png",
      base64: "dGVzdA==",
      width: 100,
      height: 100,
    }

    render(<AttachmentPreviewDialog attachment={attachment} onClose={() => {}} />)

    expect(screen.getByText("Image Preview")).toBeInTheDocument()
    expect(screen.getByAltText("Attachment preview")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /download/i })).toBeInTheDocument()
  })

  it("renders file attachment preview with content and copy button", () => {
    const attachment: MessageContentPart = {
      type: "file",
      name: "script.py",
      mimeType: "text/x-python",
      text: 'print("hello world")',
    }

    render(<AttachmentPreviewDialog attachment={attachment} onClose={() => {}} />)

    expect(screen.getByText("script.py")).toBeInTheDocument()
    expect(screen.getByText('print("hello world")')).toBeInTheDocument()

    const copyBtn = screen.getByRole("button", { name: /copy content/i })
    expect(copyBtn).toBeInTheDocument()
  })
})
