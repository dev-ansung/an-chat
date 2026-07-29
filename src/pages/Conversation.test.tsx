import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"

vi.mock("browser-image-compression", () => {
  const fn = vi.fn(async (file: File) => file)
  return {
    default: Object.assign(fn, {
      getDataUrlFromFile: vi.fn(async () => "data:image/png;base64,AAAA"),
      loadImage: vi.fn(async () => ({ naturalWidth: 10, naturalHeight: 10 })),
    }),
  }
})

import { db } from "@/lib/db/schema"
import { createConversation } from "@/lib/db/conversations"
import { appendMessage, setActiveLeaf } from "@/lib/db/messages"
import { saveEndpointConfig } from "@/lib/db/settings"
import { useSettingsStore } from "@/store/settings-store"
import Conversation from "@/pages/Conversation"
import userEvent from "@testing-library/user-event"

beforeEach(async () => {
  await db.delete()
  await db.open()
  useSettingsStore.setState({ endpoints: [], activeEndpoint: null, loaded: false })
})

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<div>Home placeholder</div>} />
        <Route path="/c/:conversationId" element={<Conversation />} />
      </Routes>
    </MemoryRouter>
  )
}

describe("Conversation page", () => {
  it("redirects to / when the conversation id does not exist in the database", async () => {
    renderAt("/c/does-not-exist")

    await waitFor(
      () => {
        expect(screen.getByText("Home placeholder")).toBeInTheDocument()
      },
      { timeout: 1000 }
    )
  })

  it("renders the chat window for a conversation that does exist", async () => {
    const conversation = await createConversation("Real conversation")
    renderAt(`/c/${conversation.id}`)

    await screen.findByPlaceholderText(/send a message/i)
    expect(screen.queryByText("Home placeholder")).not.toBeInTheDocument()
  })

  it("only enables Delete button on the last message of a thread", async () => {
    const conversation = await createConversation("Multi-message thread")
    const m1 = await appendMessage(conversation.id, null, "user", [{ type: "text", text: "First message" }])
    const m2 = await appendMessage(conversation.id, m1.id, "assistant", [{ type: "text", text: "Second message" }])
    await setActiveLeaf(conversation.id, m2.id)

    renderAt(`/c/${conversation.id}`)

    await screen.findByText("First message")
    await screen.findByText("Second message")

    const deleteButtons = screen.getAllByRole("button", { name: "Delete" })
    expect(deleteButtons).toHaveLength(2)

    expect(deleteButtons[0]).toBeDisabled()
    expect(deleteButtons[1]).not.toBeDisabled()
  })

  it("model selection is session-only: not persisted, and reset when switching conversations", async () => {
    await saveEndpointConfig({
      id: "ep-1",
      name: "LM Studio",
      baseUrl: "http://localhost:1234/v1",
      apiKey: null,
      defaultModel: "model-default",
      isDefault: true,
      availableModels: ["model-default", "model-other"],
    })

    const convoA = await createConversation("Conversation A")
    const convoB = await createConversation("Conversation B")

    const user = userEvent.setup()
    const { unmount } = renderAt(`/c/${convoA.id}`)

    await waitFor(() => {
      expect(useSettingsStore.getState().activeEndpoint?.id).toBe("ep-1")
    })

    const modelButton = await screen.findByRole("button", { name: "Select model" })
    await waitFor(() => expect(modelButton).toHaveTextContent("model-default"))

    await user.click(modelButton)
    await user.click(await screen.findByText("model-other"))

    await waitFor(() => expect(modelButton).toHaveTextContent("model-other"))

    // not persisted to Dexie
    const stored = await db.conversations.get(convoA.id)
    expect(stored).not.toHaveProperty("modelOverride")

    unmount()

    // switching to a different conversation falls back to the endpoint default,
    // not the previously-picked model
    renderAt(`/c/${convoB.id}`)
    const modelButtonB = await screen.findByRole("button", { name: "Select model" })
    await waitFor(() => expect(modelButtonB).toHaveTextContent("model-default"))
    expect(screen.queryByText("model-other")).not.toBeInTheDocument()
  })
})
