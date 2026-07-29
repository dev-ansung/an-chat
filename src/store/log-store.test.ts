import { beforeEach, describe, expect, it } from "vitest"

import { useLogStore } from "@/store/log-store"

describe("log-store", () => {
  beforeEach(() => {
    useLogStore.setState({ entries: [] })
  })

  it("adds entries with generated id and timestamp", () => {
    useLogStore.getState().addEntry({ source: "llm", level: "info", message: "hello" })
    const [entry] = useLogStore.getState().entries
    expect(entry.message).toBe("hello")
    expect(entry.source).toBe("llm")
    expect(entry.level).toBe("info")
    expect(entry.id).toBeTruthy()
    expect(entry.timestamp).toBeGreaterThan(0)
    expect(entry.repeatCount).toBe(1)
  })

  it("collapses consecutive identical source+message entries into one with a repeat count", () => {
    useLogStore.getState().addEntry({ source: "db", level: "info", message: "messages.put [msg-1]" })
    useLogStore.getState().addEntry({ source: "db", level: "info", message: "messages.put [msg-1]" })
    useLogStore.getState().addEntry({ source: "db", level: "info", message: "messages.put [msg-1]" })
    const entries = useLogStore.getState().entries
    expect(entries).toHaveLength(1)
    expect(entries[0].repeatCount).toBe(3)
  })

  it("does not collapse entries with a different source or message", () => {
    useLogStore.getState().addEntry({ source: "db", level: "info", message: "messages.put [msg-1]" })
    useLogStore.getState().addEntry({ source: "db", level: "info", message: "messages.put [msg-2]" })
    useLogStore.getState().addEntry({ source: "llm", level: "info", message: "messages.put [msg-2]" })
    const entries = useLogStore.getState().entries
    expect(entries).toHaveLength(3)
    expect(entries.every((e) => e.repeatCount === 1)).toBe(true)
  })

  it("caps the buffer at 500 entries, dropping the oldest", () => {
    for (let i = 0; i < 510; i++) {
      useLogStore.getState().addEntry({ source: "test", level: "info", message: `msg-${i}` })
    }
    const entries = useLogStore.getState().entries
    expect(entries).toHaveLength(500)
    expect(entries[0].message).toBe("msg-10")
    expect(entries[entries.length - 1].message).toBe("msg-509")
  })

  it("clears all entries", () => {
    useLogStore.getState().addEntry({ source: "test", level: "info", message: "x" })
    useLogStore.getState().clear()
    expect(useLogStore.getState().entries).toHaveLength(0)
  })
})
