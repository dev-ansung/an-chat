import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

vi.mock("@/lib/llm/openai-compatible-client", () => ({
  resolveModels: vi.fn(async (baseUrl: string) => ({
    baseUrl: baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`,
    models: [{ id: "model-a" }, { id: "model-b" }],
  })),
}))

import { db } from "@/lib/db/schema"
import { saveEndpointConfig } from "@/lib/db/settings"
import { EndpointForm } from "@/components/settings/endpoint-form"

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe("EndpointForm", () => {
  it("shows a list of configured endpoints, not an always-open edit form", async () => {
    await saveEndpointConfig({
      id: "ep-1",
      name: "LM Studio",
      baseUrl: "http://localhost:1234/v1",
      apiKey: null,
      defaultModel: "qwen/qwen3.5-4b",
      isDefault: true,
    })

    render(<EndpointForm />)

    await screen.findByText("LM Studio")
    expect(screen.getByText("http://localhost:1234/v1")).toBeInTheDocument()
    expect(screen.getByText("Default")).toBeInTheDocument()
    // the edit form (Base URL field) should not be visible until a row is clicked
    expect(screen.queryByPlaceholderText("http://localhost:1234/v1")).not.toBeInTheDocument()
  })

  it("opens the edit form when a row is clicked, and nothing is persisted until Save", async () => {
    const user = userEvent.setup()
    await saveEndpointConfig({
      id: "ep-1",
      name: "LM Studio",
      baseUrl: "http://localhost:1234/v1",
      apiKey: null,
      defaultModel: "qwen/qwen3.5-4b",
      isDefault: true,
    })

    render(<EndpointForm />)
    await user.click(await screen.findByText("LM Studio"))

    const nameInput = await screen.findByDisplayValue("LM Studio")
    await user.clear(nameInput)
    await user.type(nameInput, "Renamed")

    // edits are local until Save is clicked
    const stored = await db.endpointConfigs.get("ep-1")
    expect(stored?.name).toBe("LM Studio")

    await user.click(screen.getByRole("button", { name: /^save$/i }))

    await waitFor(async () => {
      const updated = await db.endpointConfigs.get("ep-1")
      expect(updated?.name).toBe("Renamed")
    })

    // back on the list view after saving
    expect(await screen.findByText("Renamed")).toBeInTheDocument()
  })

  it("does not clobber isDefault when Fetch models corrects the base URL then a model is picked", async () => {
    const user = userEvent.setup()
    render(<EndpointForm />)

    await user.click(screen.getByText("Add endpoint"))

    const baseUrlInput = await screen.findByPlaceholderText("http://localhost:1234/v1")
    await user.type(baseUrlInput, "http://localhost:1234")

    await user.click(screen.getByText("Fetch models"))
    await waitFor(() => {
      expect(screen.getByDisplayValue("http://localhost:1234/v1")).toBeInTheDocument()
    })

    const select = document.querySelector('[id^="model-"]') as HTMLElement
    await user.click(select)
    const option = await screen.findByRole("option", { name: "model-a" })
    await user.click(option)

    await user.click(screen.getByRole("button", { name: /^save$/i }))

    await waitFor(async () => {
      const endpoints = await db.endpointConfigs.toArray()
      expect(endpoints).toHaveLength(1)
      expect(endpoints[0].baseUrl).toBe("http://localhost:1234/v1")
      expect(endpoints[0].defaultModel).toBe("model-a")
      // first endpoint is default by construction - must survive the save
      expect(endpoints[0].isDefault).toBe(true)
    })
  })

  it("deletes an endpoint from the edit form", async () => {
    const user = userEvent.setup()
    await saveEndpointConfig({
      id: "ep-1",
      name: "LM Studio",
      baseUrl: "http://localhost:1234/v1",
      apiKey: null,
      defaultModel: null,
      isDefault: true,
    })

    render(<EndpointForm />)
    await user.click(await screen.findByText("LM Studio"))
    await user.click(screen.getByRole("button", { name: /remove endpoint/i }))

    await waitFor(async () => {
      const endpoints = await db.endpointConfigs.toArray()
      expect(endpoints).toHaveLength(0)
    })
  })

  it("persists availableModels on EndpointConfig when Fetch models is clicked and saved", async () => {
    const user = userEvent.setup()
    render(<EndpointForm />)

    await user.click(screen.getByText("Add endpoint"))

    const baseUrlInput = await screen.findByPlaceholderText("http://localhost:1234/v1")
    await user.type(baseUrlInput, "http://localhost:1234/v1")

    await user.click(screen.getByText("Fetch models"))
    await waitFor(() => {
      expect(screen.getByText("Fetch models")).not.toBeDisabled()
    })

    await user.click(screen.getByRole("button", { name: /^save$/i }))

    await waitFor(async () => {
      const endpoints = await db.endpointConfigs.toArray()
      expect(endpoints).toHaveLength(1)
      expect(endpoints[0].availableModels).toEqual(["model-a", "model-b"])
    })
  })
})
