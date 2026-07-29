import { describe, expect, it } from "vitest"
import { useSettingsStore } from "@/store/settings-store"
import { useRetryFilterStore } from "@/store/retry-filter-store"
import { useGenerationDefaultsStore } from "@/store/generation-defaults-store"

describe("Settings Stores", () => {
  it("initializes useSettingsStore with default state", () => {
    const state = useSettingsStore.getState()
    expect(state.loaded).toBe(false)
    expect(state.endpoints).toEqual([])
    expect(state.activeEndpoint).toBeNull()
  })

  it("updates useRetryFilterStore policy state", () => {
    useRetryFilterStore.getState().setPolicy({ maxAttempts: 5 })
    expect(useRetryFilterStore.getState().maxAttempts).toBe(5)
  })

  it("updates useGenerationDefaultsStore settings", () => {
    useGenerationDefaultsStore.getState().setDefaults({ temperature: 0.9 })
    expect(useGenerationDefaultsStore.getState().temperature).toBe(0.9)
  })
})
