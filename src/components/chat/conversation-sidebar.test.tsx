import { beforeEach, describe, expect, it } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"

import { db } from "@/lib/db/schema"
import { createConversation } from "@/lib/db/conversations"
import { SidebarProvider } from "@/components/ui/sidebar"
import { ConversationSidebar } from "@/components/chat/conversation-sidebar"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

function renderSidebar(initialPath = "/") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <SidebarProvider>
        <ConversationSidebar />
      </SidebarProvider>
    </MemoryRouter>
  )
}

describe("ConversationSidebar", () => {
  it("renames a conversation via the dropdown menu", async () => {
    const user = userEvent.setup()
    await createConversation("Original title")
    renderSidebar()

    await screen.findByText("Original title")

    const menuButton = screen.getByRole("button", { name: /more options for original title/i })
    await user.click(menuButton)

    const renameItem = await screen.findByText("Rename")
    await user.click(renameItem)

    const input = screen.getByDisplayValue("Original title")
    await user.clear(input)
    await user.type(input, "Renamed title{Enter}")

    await waitFor(async () => {
      const conversations = await db.conversations.toArray()
      expect(conversations[0].title).toBe("Renamed title")
    })
  })

  it("duplicates a conversation", async () => {
    const user = userEvent.setup()
    await createConversation("Source")
    renderSidebar()

    await screen.findByText("Source")

    const menuButton = screen.getByRole("button", { name: /more options for source/i })
    await user.click(menuButton)

    const duplicateItem = await screen.findByText("Duplicate")
    await user.click(duplicateItem)

    await waitFor(async () => {
      const conversations = await db.conversations.toArray()
      expect(conversations).toHaveLength(2)
      expect(conversations.some((c) => c.title === "Source (copy)")).toBe(true)
    })
  })

  it("deletes a conversation", async () => {
    const user = userEvent.setup()
    await createConversation("To delete")
    renderSidebar()

    await screen.findByText("To delete")

    const menuButton = screen.getByRole("button", { name: /more options for to delete/i })
    await user.click(menuButton)

    const deleteItem = await screen.findByText("Delete")
    await user.click(deleteItem)

    await waitFor(async () => {
      const conversations = await db.conversations.toArray()
      expect(conversations).toHaveLength(0)
      expect(screen.queryByText("To delete")).not.toBeInTheDocument()
    })
  })

  it("marks the row matching the current route as active, and no other row", async () => {
    const first = await createConversation("First")
    await createConversation("Second")
    renderSidebar(`/c/${first.id}`)

    await screen.findByText("First")
    await screen.findByText("Second")

    const firstRow = screen.getByRole("button", { name: "First" })
    const secondRow = screen.getByRole("button", { name: "Second" })

    expect(firstRow).toHaveAttribute("data-active")
    expect(secondRow).not.toHaveAttribute("data-active")
  })
})
