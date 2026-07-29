import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { SystemPromptDialog } from "@/components/chat/system-prompt-dialog"

describe("SystemPromptDialog", () => {
  it("allows entering a system prompt and clicking save", async () => {
    const user = userEvent.setup()
    const handleSave = vi.fn()
    const handleOpenChange = vi.fn()

    render(
      <SystemPromptDialog
        open={true}
        onOpenChange={handleOpenChange}
        initialSystemPrompt="Initial prompt"
        onSave={handleSave}
      />
    )

    const textarea = screen.getByPlaceholderText(/you are a helpful/i)
    expect(textarea).toHaveValue("Initial prompt")

    await user.clear(textarea)
    await user.type(textarea, "Act like a pirate.")

    const saveBtn = screen.getByRole("button", { name: /save system prompt/i })
    await user.click(saveBtn)

    expect(handleSave).toHaveBeenCalledWith("Act like a pirate.")
    expect(handleOpenChange).toHaveBeenCalledWith(false)
  })

  it("applies a quick preset when clicked", async () => {
    const user = userEvent.setup()
    const handleSave = vi.fn()
    const handleOpenChange = vi.fn()

    render(
      <SystemPromptDialog
        open={true}
        onOpenChange={handleOpenChange}
        onSave={handleSave}
      />
    )

    const presetBtn = screen.getByRole("button", { name: /concise developer/i })
    await user.click(presetBtn)

    const textarea = screen.getByPlaceholderText(/you are a helpful/i)
    expect(textarea).toHaveValue(
      "You are an expert software engineer. Provide clear, concise, production-ready code with minimal unnecessary explanation."
    )
  })
})
