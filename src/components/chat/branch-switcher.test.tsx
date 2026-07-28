import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { BranchSwitcher } from "@/components/chat/branch-switcher"

describe("BranchSwitcher", () => {
  it("renders nothing when there is only one branch", () => {
    const { container } = render(
      <BranchSwitcher index={1} total={1} onPrevious={() => {}} onNext={() => {}} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it("renders n/m for multiple branches", () => {
    render(<BranchSwitcher index={2} total={3} onPrevious={() => {}} onNext={() => {}} />)
    expect(screen.getByText("2/3")).toBeInTheDocument()
  })

  it("calls onNext when the next button is clicked", async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<BranchSwitcher index={1} total={3} onPrevious={() => {}} onNext={onNext} />)

    await user.click(screen.getByRole("button", { name: /next branch/i }))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it("calls onPrevious when the previous button is clicked", async () => {
    const user = userEvent.setup()
    const onPrevious = vi.fn()
    render(<BranchSwitcher index={2} total={3} onPrevious={onPrevious} onNext={() => {}} />)

    await user.click(screen.getByRole("button", { name: /previous branch/i }))
    expect(onPrevious).toHaveBeenCalledTimes(1)
  })

  it("disables previous at the first branch and next at the last", () => {
    render(<BranchSwitcher index={1} total={3} onPrevious={() => {}} onNext={() => {}} />)
    expect(screen.getByRole("button", { name: /previous branch/i })).toBeDisabled()
    expect(screen.getByRole("button", { name: /next branch/i })).not.toBeDisabled()
  })
})
