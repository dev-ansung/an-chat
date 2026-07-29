import { useEffect, useState, type ReactNode } from "react"

import { log } from "@/lib/logger"

interface DbGateProps {
  children: ReactNode
  open: () => Promise<unknown>
}

// A rejected Dexie db.open() (e.g. a failed version upgrade) is a promise
// rejection, not a render error - React's ErrorBoundary can't catch it, so it
// needs its own gate to avoid a blank screen with no explanation.
export function DbGate({ children, open }: DbGateProps) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading")

  useEffect(() => {
    let cancelled = false
    open()
      .then(() => {
        if (!cancelled) setState("ready")
      })
      .catch((error: unknown) => {
        log("db", "error", "Failed to open database", error)
        if (!cancelled) setState("failed")
      })
    return () => {
      cancelled = true
    }
  }, [open])

  if (state === "failed") {
    return (
      <div className="flex h-screen w-screen items-center justify-center p-4 text-center text-sm text-muted-foreground">
        Failed to load your data. Try reloading the page.
      </div>
    )
  }

  if (state === "loading") {
    return null
  }

  return <>{children}</>
}
