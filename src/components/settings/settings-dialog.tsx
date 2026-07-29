import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { EndpointForm } from "@/components/settings/endpoint-form"
import { GenerationForm } from "@/components/settings/generation-form"
import { RetryFilterForm } from "@/components/settings/retry-filter-form"
import { LogView } from "@/components/settings/log-view"

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="endpoints">
          <TabsList>
            <TabsTrigger value="endpoints">Endpoints</TabsTrigger>
            <TabsTrigger value="retry">Retry &amp; Filters</TabsTrigger>
            <TabsTrigger value="generation">Generation defaults</TabsTrigger>
            <TabsTrigger value="logs">Logs</TabsTrigger>
          </TabsList>

          <TabsContent value="endpoints" className="max-h-[60vh] overflow-y-auto">
            <EndpointForm />
          </TabsContent>

          <TabsContent value="retry" className="max-h-[60vh] overflow-y-auto">
            <RetryFilterForm />
          </TabsContent>

          <TabsContent value="generation" className="max-h-[60vh] overflow-y-auto">
            <GenerationForm />
          </TabsContent>

          <TabsContent value="logs" className="max-h-[60vh] overflow-y-auto">
            <LogView />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
