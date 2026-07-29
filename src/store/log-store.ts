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

export interface LogState {
  entries: LogEntry[]
  addEntry: (entry: Omit<LogEntry, "id" | "timestamp" | "repeatCount">) => void
  clear: () => void
}

export const useLogStore = create<LogState>((set) => ({
  entries: [],
  addEntry: (entry) =>
    set((state) => {
      const last = state.entries[state.entries.length - 1]
      // Collapse bursts of the same event (e.g. a DB write on every streamed
      // token) into one row with a repeat count instead of flooding the list.
      if (last && last.source === entry.source && last.message === entry.message) {
        const collapsed = { ...last, timestamp: Date.now(), detail: entry.detail, repeatCount: last.repeatCount + 1 }
        return { entries: [...state.entries.slice(0, -1), collapsed] }
      }
      return {
        entries: [
          ...state.entries,
          { ...entry, id: crypto.randomUUID(), timestamp: Date.now(), repeatCount: 1 },
        ].slice(-MAX_ENTRIES),
      }
    }),
  clear: () => set({ entries: [] }),
}))
