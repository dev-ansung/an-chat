import { useMemo, useState } from "react"

import { useLogStore, type LogEntry } from "@/store/log-store"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

function formatTimestamp(timestamp: number) {
  const date = new Date(timestamp)
  const time = date.toLocaleTimeString(undefined, { hour12: false })
  const ms = String(date.getMilliseconds()).padStart(3, "0")
  return `${time}.${ms}`
}

function formatDetail(detail: unknown) {
  if (detail instanceof Error) {
    return detail.stack ?? String(detail)
  }
  try {
    return JSON.stringify(detail, null, 2)
  } catch {
    return String(detail)
  }
}

const levelStyles: Record<LogEntry["level"], string> = {
  error: "text-destructive",
  warn: "text-amber-600 dark:text-amber-500",
  info: "text-muted-foreground",
}

function LogRow({ entry }: { entry: LogEntry }) {
  const [expanded, setExpanded] = useState(false)
  const hasDetail = entry.detail !== undefined

  return (
    <div
      className={cn(
        "flex min-w-0 max-w-full items-start gap-2 border-b border-border px-2.5 py-1.5 font-mono text-xs leading-relaxed last:border-b-0",
        hasDetail && "cursor-pointer hover:bg-muted/50"
      )}
      onClick={hasDetail ? () => setExpanded((v) => !v) : undefined}
    >
      <span className="shrink-0 text-muted-foreground/70 tabular-nums">{formatTimestamp(entry.timestamp)}</span>
      <span className={cn("w-10 shrink-0 font-semibold uppercase", levelStyles[entry.level])}>
        {entry.level}
      </span>
      <span className="w-12 shrink-0 truncate text-muted-foreground">{entry.source}</span>
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 flex-1 break-all whitespace-pre-wrap text-foreground">{entry.message}</span>
          {hasDetail && (
            <span className="shrink-0 text-muted-foreground/70">{expanded ? "▲" : "▼"}</span>
          )}
        </div>
        {expanded && hasDetail && (
          <pre className="mt-1.5 max-w-full overflow-x-auto rounded bg-muted/80 p-2 font-mono text-xs text-muted-foreground whitespace-pre-wrap break-all">
            {formatDetail(entry.detail)}
          </pre>
        )}
      </div>
      {entry.repeatCount > 1 && (
        <span className="h-fit shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          ×{entry.repeatCount}
        </span>
      )}
    </div>
  )
}

export function LogView() {
  const entries = useLogStore((state) => state.entries)
  const clear = useLogStore((state) => state.clear)

  const sortedEntries = useMemo(() => {
    return [...entries].reverse()
  }, [entries])

  const handleCopy = () => {
    const text = sortedEntries
      .map(
        (e) =>
          `${formatTimestamp(e.timestamp)} ${e.level.toUpperCase()} ${e.source} ${e.message}${e.repeatCount > 1 ? ` (x${e.repeatCount})` : ""}`
      )
      .join("\n")
    navigator.clipboard.writeText(text)
  }

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(sortedEntries, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `an-chat-logs-${Date.now()}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {entries.length} {entries.length === 1 ? "entry" : "entries"}
        </span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleCopy} disabled={entries.length === 0}>
            Copy
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleExport} disabled={entries.length === 0}>
            Export
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={clear} disabled={entries.length === 0}>
            Clear
          </Button>
        </div>
      </div>
      <div className="max-h-[60vh] min-w-0 max-w-full overflow-y-auto overflow-x-hidden rounded-md border border-border">
        {sortedEntries.length === 0 ? (
          <p className="p-4 text-center text-sm text-muted-foreground">No log entries yet.</p>
        ) : (
          sortedEntries.map((entry) => <LogRow key={entry.id} entry={entry} />)
        )}
      </div>
    </div>
  )
}
