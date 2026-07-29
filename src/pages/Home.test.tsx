import { beforeEach, describe, expect, it } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"

import { db } from "@/lib/db/schema"
import { createConversation } from "@/lib/db/conversations"
import Home from "@/pages/Home"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("Home page welcome view", () => {
  it("renders the welcome view and does not auto-redirect even when conversations exist", async () => {
    await createConversation("Existing Chat")

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:conversationId" element={<div>Conversation View</div>} />
        </Routes>
      </MemoryRouter>
    )

    await screen.findByRole("heading", { name: "an-chat" })
    expect(screen.getByText("Local-first chat interface for your LLM endpoints.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /new chat/i })).toBeInTheDocument()
    expect(screen.queryByText("Conversation View")).not.toBeInTheDocument()
  })

  it("creates a new conversation and navigates to it when New chat is clicked", async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:conversationId" element={<div>Conversation View</div>} />
        </Routes>
      </MemoryRouter>
    )

    const newChatBtn = await screen.findByRole("button", { name: /new chat/i })
    await user.click(newChatBtn)

    await waitFor(async () => {
      expect(screen.getByText("Conversation View")).toBeInTheDocument()
      const conversations = await db.conversations.toArray()
      expect(conversations).toHaveLength(1)
    })
  })
})
