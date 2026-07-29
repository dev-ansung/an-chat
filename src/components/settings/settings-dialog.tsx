import { useState, useMemo } from "react"
import { AlertTriangleIcon } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { EndpointForm } from "@/components/settings/endpoint-form"
import { GenerationForm } from "@/components/settings/generation-form"
import { RetryFilterForm } from "@/components/settings/retry-filter-form"
import { LogView } from "@/components/settings/log-view"
import { Button } from "@/components/ui/button"

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const [dirtyState, setDirtyState] = useState<Record<string, boolean>>({})
  const [showConfirm, setShowConfirm] = useState(false)

  const [prevOpen, setPrevOpen] = useState(open)
  if (prevOpen !== open) {
    setPrevOpen(open)
    if (!open) {
      setDirtyState({})
      setShowConfirm(false)
    }
  }

  const isAnyDirty = useMemo(() => Object.values(dirtyState).some(Boolean), [dirtyState])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isAnyDirty) {
      setShowConfirm(true)
      return
    }
    onOpenChange(nextOpen)
  }

  const handleDirtyChange = (formId: string, dirty: boolean) => {
    setDirtyState((prev) => (prev[formId] === dirty ? prev : { ...prev, [formId]: dirty }))
  }

  const handleConfirmDiscard = () => {
    setShowConfirm(false)
    setDirtyState({})
    onOpenChange(false)
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
          </DialogHeader>

          <Tabs defaultValue="endpoints" className="min-w-0">
            <TabsList className="w-full min-w-0 overflow-x-auto">
              <TabsTrigger value="endpoints">Endpoints</TabsTrigger>
              <TabsTrigger value="retry">Retry &amp; Filters</TabsTrigger>
              <TabsTrigger value="generation">Generation defaults</TabsTrigger>
              <TabsTrigger value="logs">Logs</TabsTrigger>
            </TabsList>

            <TabsContent value="endpoints" className="max-h-[60vh] overflow-y-auto">
              <EndpointForm onDirtyChange={(d) => handleDirtyChange("endpoints", d)} />
            </TabsContent>

            <TabsContent value="retry" className="max-h-[60vh] overflow-y-auto">
              <RetryFilterForm onDirtyChange={(d) => handleDirtyChange("retry", d)} />
            </TabsContent>

            <TabsContent value="generation" className="max-h-[60vh] overflow-y-auto">
              <GenerationForm onDirtyChange={(d) => handleDirtyChange("generation", d)} />
            </TabsContent>

            <TabsContent value="logs" className="max-h-[60vh] overflow-y-auto">
              <LogView />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Confirmation modal for discarding unsaved changes */}
      <Dialog open={showConfirm} onOpenChange={(o) => !o && setShowConfirm(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangleIcon className="size-5" />
              <DialogTitle>Discard unsaved changes?</DialogTitle>
            </div>
            <DialogDescription>
              You have unsaved changes in Settings. Leaving now will discard all your changes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowConfirm(false)}
            >
              Keep editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDiscard}
            >
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
