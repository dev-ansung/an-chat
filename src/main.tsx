import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { HashRouter } from "react-router-dom"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ErrorBoundary } from "@/components/error-boundary"
import { DbGate } from "@/components/db-gate"
import { db } from "@/lib/db/schema"
import { log } from "@/lib/logger"

window.addEventListener("error", (event) => {
  log("window", "error", event.message, event.error ?? event)
})

window.addEventListener("unhandledrejection", (event) => {
  log("window", "error", "Unhandled promise rejection", event.reason)
})

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <DbGate open={() => db.open()}>
        <ThemeProvider>
          <TooltipProvider>
            <HashRouter>
              <App />
            </HashRouter>
          </TooltipProvider>
        </ThemeProvider>
      </DbGate>
    </ErrorBoundary>
  </StrictMode>
)
