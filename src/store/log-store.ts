import { create } from "zustand"

export type LogLevel = "info" | "warn" | "error"

export interface LogEntry {
  id: string
  level: LogLevel
  timestamp: number
  source: string
  message: string
  detail?: unknown
  repeatCount: number
}

const MAX_ENTRIES = 500

// A count cap alone doesn't bound memory - a single `detail` payload (e.g. a
// DB row or LLM request body containing base64 image data) can be many MB on
// its own, and up to MAX_ENTRIES of those can be retained simultaneously.
// Cap each entry's serialized size independently of the count cap.
const MAX_DETAIL_BYTES = 4096

function boundDetail(detail: unknown): unknown {
  if (detail === undefined) {
    return undefined
  }
  let serialized: string
  try {
    serialized = JSON.stringify(detail) ?? String(detail)
  } catch {
    return "[unserializable detail, redacted]"
  }
  if (serialized.length <= MAX_DETAIL_BYTES) {
    return detail
  }
  return `[detail truncated, ${serialized.length} bytes]`
}

export interface LogState {
  entries: LogEntry[]
  addEntry: (entry: Omit<LogEntry, "id" | "timestamp" | "repeatCount">) => void
  clear: () => void
}

export const useLogStore = create<LogState>((set) => ({
  entries: [],
  addEntry: (entry) =>
    set((state) => {
      const detail = boundDetail(entry.detail)
      const last = state.entries[state.entries.length - 1]
      // Collapse bursts of the same event (e.g. a DB write on every streamed
      // token) into one row with a repeat count instead of flooding the list.
      if (last && last.source === entry.source && last.message === entry.message) {
        const collapsed = { ...last, timestamp: Date.now(), detail, repeatCount: last.repeatCount + 1 }
        return { entries: [...state.entries.slice(0, -1), collapsed] }
      }
      return {
        entries: [
          ...state.entries,
          { ...entry, detail, id: crypto.randomUUID(), timestamp: Date.now(), repeatCount: 1 },
        ].slice(-MAX_ENTRIES),
      }
    }),
  clear: () => set({ entries: [] }),
}))
