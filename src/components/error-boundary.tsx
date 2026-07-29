import { Component, type ErrorInfo, type ReactNode } from "react"

import { log } from "@/lib/logger"

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    log("react", "error", error.message, { error, componentStack: info.componentStack })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center p-4 text-center text-sm text-muted-foreground">
          Something went wrong. Check Settings → Logs for details, then reload.
        </div>
      )
    }
    return this.props.children
  }
}
