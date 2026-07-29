import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"

vi.mock("browser-image-compression", () => {
  const fn = vi.fn(async (file: File) => file)
  return {
    default: Object.assign(fn, {
      getDataUrlFromFile: vi.fn(async () => "data:image/png;base64,AAAA"),
      loadImage: vi.fn(async () => ({ naturalWidth: 10, naturalHeight: 10 })),
    }),
  }
})

import { Composer } from "@/components/chat/composer"

describe("Composer", () => {
  it("invokes onSend with the typed message when the send button is clicked", async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()

    render(
      <MemoryRouter>
        <Composer onSend={onSend} isStreaming={false} onStop={() => {}} />
      </MemoryRouter>
    )

    const textarea = screen.getByPlaceholderText(/send a message/i)
    await user.type(textarea, "Hello there")

    const sendButton = screen.getByRole("button", { name: /send/i })
    await user.click(sendButton)

    expect(onSend).toHaveBeenCalledWith("Hello there", [])
  })

  it("does not invoke onSend for an empty message", async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()

    render(
      <MemoryRouter>
        <Composer onSend={onSend} isStreaming={false} onStop={() => {}} />
      </MemoryRouter>
    )

    const sendButton = screen.getByRole("button", { name: /send/i })
    await user.click(sendButton)

    expect(onSend).not.toHaveBeenCalled()
  })

  it("shows a stop button while streaming", () => {
    render(
      <MemoryRouter>
        <Composer onSend={() => {}} isStreaming onStop={() => {}} />
      </MemoryRouter>
    )

    expect(screen.getByRole("button", { name: /stop/i })).toBeInTheDocument()
  })

  it("shows a thumbnail after attaching an image file", async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <Composer onSend={() => {}} isStreaming={false} onStop={() => {}} />
      </MemoryRouter>
    )

    const file = new File(["fake-image-bytes"], "photo.png", { type: "image/png" })
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(fileInput, file)

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /remove photo.png/i })).toBeInTheDocument()
    })
  })

  it("allows sending an image with no text", async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()

    render(
      <MemoryRouter>
        <Composer onSend={onSend} isStreaming={false} onStop={() => {}} />
      </MemoryRouter>
    )

    const file = new File(["fake-image-bytes"], "photo.png", { type: "image/png" })
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(fileInput, file)

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /remove photo.png/i })).toBeInTheDocument()
    })

    // wait for the debounced compression pass to settle before sending
    await new Promise((resolve) => setTimeout(resolve, 400))

    const sendButton = screen.getByRole("button", { name: /send/i })
    await user.click(sendButton)

    await waitFor(
      () => {
        expect(onSend).toHaveBeenCalledTimes(1)
      },
      { timeout: 3000 }
    )
    const [text, parts] = onSend.mock.calls[0]
    expect(text).toBe("")
    expect(parts).toHaveLength(1)
    expect(parts[0].type).toBe("image")
  })

  it("the + button opens the attach menu, not a new-conversation action", async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <Composer onSend={() => {}} isStreaming={false} onStop={() => {}} />
      </MemoryRouter>
    )

    expect(screen.queryByRole("button", { name: /new conversation/i })).not.toBeInTheDocument()

    const attachButton = screen.getByRole("button", { name: /^attach$/i })
    await user.click(attachButton)

    expect(await screen.findByText("Attach file")).toBeInTheDocument()
    expect(screen.getByText("Attach image")).toBeInTheDocument()
  })

  it("renders a regenerate icon button when draft is empty and lastMessageRole is user, and clicking it invokes onRetryLastMessage", async () => {
    const user = userEvent.setup()
    const onRetryLastMessage = vi.fn()
    const onSend = vi.fn()

    render(
      <MemoryRouter>
        <Composer
          onSend={onSend}
          isStreaming={false}
          onStop={() => {}}
          lastMessageRole="user"
          onRetryLastMessage={onRetryLastMessage}
        />
      </MemoryRouter>
    )

    const regenButton = screen.getByRole("button", { name: /regenerate/i })
    expect(regenButton).toBeInTheDocument()

    await user.click(regenButton)
    expect(onRetryLastMessage).toHaveBeenCalledTimes(1)
    expect(onSend).not.toHaveBeenCalled()

    const textarea = screen.getByPlaceholderText(/send a message/i)
    await user.type(textarea, "New text")

    expect(screen.queryByRole("button", { name: /regenerate/i })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /send/i })).toBeInTheDocument()
  })

  it("sends message when Cmd+Enter is pressed", async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()

    render(
      <MemoryRouter>
        <Composer onSend={onSend} isStreaming={false} onStop={() => {}} />
      </MemoryRouter>
    )

    const textarea = screen.getByPlaceholderText(/send a message/i)
    await user.type(textarea, "Multi-line prompt{Meta>}{Enter}{/Meta}")

    expect(onSend).toHaveBeenCalledWith("Multi-line prompt", [])
  })

  it("revokes Object URLs when attachments are removed", async () => {
    const user = userEvent.setup()
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
    const onSend = vi.fn()

    render(
      <MemoryRouter>
        <Composer onSend={onSend} isStreaming={false} onStop={() => {}} />
      </MemoryRouter>
    )

    const file = new File(["fake-bytes"], "photo.png", { type: "image/png" })
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(fileInput, file)

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /remove photo.png/i })).toBeInTheDocument()
    })

    const removeBtn = screen.getByRole("button", { name: /remove photo.png/i })
    await user.click(removeBtn)

    expect(revokeSpy).toHaveBeenCalled()
    revokeSpy.mockRestore()
  })
})
