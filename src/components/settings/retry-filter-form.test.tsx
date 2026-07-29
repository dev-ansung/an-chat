import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { useRetryFilterStore, DEFAULT_RETRY_POLICY } from "@/store/retry-filter-store"
import { RetryFilterForm } from "@/components/settings/retry-filter-form"

beforeEach(() => {
  useRetryFilterStore.setState(DEFAULT_RETRY_POLICY)
})

afterEach(() => {
  useRetryFilterStore.setState(DEFAULT_RETRY_POLICY)
})

describe("RetryFilterForm", () => {
  it("does not update the store until Save is clicked", async () => {
    const user = userEvent.setup()
    render(<RetryFilterForm />)

    const phraseInput = screen.getByPlaceholderText(/add text to match/i)
    await user.type(phraseInput, "sorry")
    const addButton = screen.getByRole("button", { name: /^add$/i })
    await user.click(addButton)

    expect(useRetryFilterStore.getState().pattern).toBe("")

    await user.click(screen.getByRole("button", { name: /^save$/i }))

    expect(useRetryFilterStore.getState().pattern).toBe("sorry")
  })

  it("Reset discards local edits without touching the store", async () => {
    const user = userEvent.setup()
    render(<RetryFilterForm />)

    const maxAttemptsInput = screen.getByLabelText("Max attempts")
    fireEvent.change(maxAttemptsInput, { target: { value: "9" } })

    await user.click(screen.getByRole("button", { name: /^reset$/i }))

    expect(screen.getByLabelText("Max attempts")).toHaveValue(DEFAULT_RETRY_POLICY.maxAttempts)
    expect(useRetryFilterStore.getState().maxAttempts).toBe(DEFAULT_RETRY_POLICY.maxAttempts)
  })

  it("disables Save and Reset when there are no unsaved changes", () => {
    render(<RetryFilterForm />)

    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled()
    expect(screen.getByRole("button", { name: /^reset$/i })).toBeDisabled()
  })
})
