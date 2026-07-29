import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import {
  useGenerationDefaultsStore,
  DEFAULT_GENERATION_SETTINGS,
} from "@/store/generation-defaults-store"
import { GenerationForm } from "@/components/settings/generation-form"

beforeEach(() => {
  useGenerationDefaultsStore.setState(DEFAULT_GENERATION_SETTINGS)
})

afterEach(() => {
  useGenerationDefaultsStore.setState(DEFAULT_GENERATION_SETTINGS)
})

describe("GenerationForm", () => {
  it("does not update the store until Save is clicked", async () => {
    const user = userEvent.setup()
    render(<GenerationForm />)

    const maxTokensInput = screen.getByLabelText("Max tokens")
    fireEvent.change(maxTokensInput, { target: { value: "4096" } })

    expect(useGenerationDefaultsStore.getState().maxTokens).toBe(DEFAULT_GENERATION_SETTINGS.maxTokens)

    await user.click(screen.getByRole("button", { name: /^save$/i }))

    expect(useGenerationDefaultsStore.getState().maxTokens).toBe(4096)
  })

  it("Reset discards local edits without touching the store", async () => {
    const user = userEvent.setup()
    render(<GenerationForm />)

    const maxTokensInput = screen.getByLabelText("Max tokens")
    fireEvent.change(maxTokensInput, { target: { value: "9999" } })

    await user.click(screen.getByRole("button", { name: /^reset$/i }))

    expect(screen.getByLabelText("Max tokens")).toHaveValue(DEFAULT_GENERATION_SETTINGS.maxTokens)
    expect(useGenerationDefaultsStore.getState().maxTokens).toBe(DEFAULT_GENERATION_SETTINGS.maxTokens)
  })

  it("disables Save and Reset when there are no unsaved changes", () => {
    render(<GenerationForm />)

    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled()
    expect(screen.getByRole("button", { name: /^reset$/i })).toBeDisabled()
  })
})
