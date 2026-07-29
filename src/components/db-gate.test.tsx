import { describe, expect, it } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import { DbGate } from "@/components/db-gate"

describe("DbGate", () => {
  it("renders children once the database opens successfully", async () => {
    render(
      <DbGate open={() => Promise.resolve()}>
        <div>App content</div>
      </DbGate>
    )

    await waitFor(() => {
      expect(screen.getByText("App content")).toBeInTheDocument()
    })
  })

  it("renders a fallback instead of children when the database fails to open", async () => {
    render(
      <DbGate open={() => Promise.reject(new Error("boom"))}>
        <div>App content</div>
      </DbGate>
    )

    await waitFor(() => {
      expect(screen.getByText(/failed to load your data/i)).toBeInTheDocument()
    })
    expect(screen.queryByText("App content")).not.toBeInTheDocument()
  })
})
