import { useLogStore, type LogLevel } from "@/store/log-store"

export function log(source: string, level: LogLevel, message: string, detail?: unknown) {
  useLogStore.getState().addEntry({ source, level, message, detail })
  const consoleMethod = level === "error" ? console.error : level === "warn" ? console.warn : console.log
  consoleMethod(`[${source}] ${message}`, detail ?? "")
}
