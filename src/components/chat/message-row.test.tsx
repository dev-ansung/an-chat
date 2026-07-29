import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"

import { MessageRow } from "@/components/chat/message-row"
import { db } from "@/lib/db/schema"
import type { Message as DbMessage } from "@/lib/db/schema"

function makeMessage(overrides: Partial<DbMessage> = {}): DbMessage {
  return {
    id: "m1",
    conversationId: "c1",
    parentId: null,
    role: "assistant",
    content: [{ type: "text", text: "Hello" }],
    createdAt: Date.now(),
    status: "complete",
    finishReason: "stop",
    model: "test-model",
    retryCount: 0,
    deletedAt: null,
    ...overrides,
  }
}

describe("MessageRow live stats", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("shows a live-updating elapsed time while streaming, not just a fixed post-completion stat", () => {
    const startedAt = Date.now()
    const message = makeMessage({
      status: "streaming",
      createdAt: startedAt,
      content: [{ type: "text", text: "Some partial tex" }],
      tokenCount: null,
      generationTimeMs: null,
      tokensPerSecond: null,
      finishReason: null,
    })

    render(<MessageRow message={message} />)

    expect(screen.getByText("0.0s")).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1500)
    })

    expect(screen.getByText("1.5s")).toBeInTheDocument()
    expect(screen.queryByText("0.0s")).not.toBeInTheDocument()
  })

  it("shows the final persisted stats, not a live estimate, once the message is complete", () => {
    const message = makeMessage({
      status: "complete",
      content: [{ type: "text", text: "Done." }],
      tokenCount: 42,
      generationTimeMs: 3210,
      tokensPerSecond: 13.08,
      finishReason: "stop",
    })

    render(<MessageRow message={message} />)

    expect(screen.getByText("3.21s")).toBeInTheDocument()
    expect(screen.getByText("42 tok")).toBeInTheDocument()
    expect(screen.getByText("13.1 tok/s")).toBeInTheDocument()
    expect(screen.queryByText(/^~/)).not.toBeInTheDocument()
  })

  it("groups token/time/rate into a single pill, in that order", () => {
    const message = makeMessage({
      status: "complete",
      content: [{ type: "text", text: "Done." }],
      tokenCount: 42,
      generationTimeMs: 3210,
      tokensPerSecond: 13.08,
      finishReason: "stop",
    })

    render(<MessageRow message={message} />)

    const pill = screen.getByText("42 tok").closest("span")?.parentElement
    expect(pill).not.toBeNull()
    expect(pill?.textContent).toBe("42 tok·3.21s·13.1 tok/s")
  })

  it("does not show a stat group when there are no metrics to show", () => {
    const message = makeMessage({
      status: "complete",
      content: [{ type: "text", text: "Done." }],
      tokenCount: null,
      generationTimeMs: null,
      tokensPerSecond: null,
      finishReason: null,
    })

    render(<MessageRow message={message} />)

    expect(screen.queryByText(/tok\/s|tok$/)).not.toBeInTheDocument()
  })
})

describe("MessageRow action buttons", () => {
  it("calls onExport and onBranch with the message id when buttons are clicked", () => {
    const onExport = vi.fn()
    const onBranch = vi.fn()
    const message = makeMessage({ id: "msg-123" })

    render(<MessageRow message={message} onExport={onExport} onBranch={onBranch} />)

    const exportBtn = screen.getByRole("button", { name: "Export" })
    const branchBtn = screen.getByRole("button", { name: "Branch chat after this message" })

    exportBtn.click()
    expect(onExport).toHaveBeenCalledWith("msg-123")

    branchBtn.click()
    expect(onBranch).toHaveBeenCalledWith("msg-123")
  })
})

describe("MessageRow image attachment rendering", () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it("resolves a blobId image part to a rendered data URI", async () => {
    await db.attachmentBlobs.add({
      id: "blob-1",
      kind: "image",
      mimeType: "image/png",
      data: "dGVzdA==",
      refCount: 1,
    })
    const message = makeMessage({
      role: "user",
      content: [{ type: "image", blobId: "blob-1", mimeType: "image/png", width: 10, height: 10 }],
    })

    render(<MessageRow message={message} />)

    await waitFor(() => {
      expect(screen.getByAltText("Attached image")).toHaveAttribute(
        "src",
        "data:image/png;base64,dGVzdA=="
      )
    })
  })
})

