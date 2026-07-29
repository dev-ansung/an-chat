import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { useRetryFilterStore, DEFAULT_RETRY_POLICY } from "@/store/retry-filter-store"
import { SettingsDialog } from "@/components/settings/settings-dialog"

beforeEach(() => {
  useRetryFilterStore.setState(DEFAULT_RETRY_POLICY)
})

describe("SettingsDialog discard confirmation", () => {
  it("prompts for confirmation when trying to close with unsaved changes", async () => {
    const user = userEvent.setup()
    const handleOpenChange = vi.fn()

    render(<SettingsDialog open={true} onOpenChange={handleOpenChange} />)

    // Switch to Retry & Filters tab
    const retryTab = screen.getByRole("tab", { name: /retry & filters/i })
    await user.click(retryTab)

    // Type a phrase into the phrase input
    const input = screen.getByPlaceholderText(/add text to match/i)
    await user.type(input, "new refusal phrase")
    const addButton = screen.getByRole("button", { name: /^add$/i })
    await user.click(addButton)

    // Click the dialog Close button
    const closeBtn = screen.getByRole("button", { name: "Close" })
    await user.click(closeBtn)

    // onOpenChange should NOT be called directly with false
    expect(handleOpenChange).not.toHaveBeenCalledWith(false)

    // Confirmation modal should be visible
    expect(screen.getByText("Discard unsaved changes?")).toBeInTheDocument()
    expect(
      screen.getByText("You have unsaved changes in Settings. Leaving now will discard all your changes.")
    ).toBeInTheDocument()

    // Clicking "Keep editing" cancels discard
    const keepEditingBtn = screen.getByRole("button", { name: /keep editing/i })
    await user.click(keepEditingBtn)

    expect(screen.queryByText("Discard unsaved changes?")).not.toBeInTheDocument()
    expect(handleOpenChange).not.toHaveBeenCalledWith(false)

    // Attempt close again and click "Discard changes"
    await user.click(closeBtn)
    const discardBtn = screen.getByRole("button", { name: /discard changes/i })
    await user.click(discardBtn)

    expect(handleOpenChange).toHaveBeenCalledWith(false)
  })
})
