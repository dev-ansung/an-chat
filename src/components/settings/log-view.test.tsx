import { describe, expect, it, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import { LogView } from "@/components/settings/log-view"
import { useLogStore } from "@/store/log-store"

describe("LogView", () => {
  beforeEach(() => {
    useLogStore.setState({ entries: [] })
  })

  it("renders log entries in descending time order (newest first)", () => {
    useLogStore.getState().addEntry({ source: "db", level: "info", message: "First (older)" })
    useLogStore.getState().addEntry({ source: "llm", level: "info", message: "Second (newer)" })

    render(<LogView />)

    const logMessages = screen.getAllByText(/First|Second/).map((el) => el.textContent)
    expect(logMessages).toEqual(["Second (newer)", "First (older)"])
  })
})
