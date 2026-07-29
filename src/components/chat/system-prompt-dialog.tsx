import { useState } from "react"
import { SparklesIcon, BotIcon, Trash2Icon } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

interface SystemPromptDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialSystemPrompt?: string | null
  onSave: (systemPrompt: string) => void
}

const PRESETS = [
  {
    label: "Concise Developer",
    prompt: "You are an expert software engineer. Provide clear, concise, production-ready code with minimal unnecessary explanation.",
  },
  {
    label: "Code Reviewer",
    prompt: "You are a senior code reviewer. Analyze code for bugs, security vulnerabilities, efficiency, and adherence to best practices.",
  },
  {
    label: "Direct & Helpful",
    prompt: "Be helpful, accurate, and direct. Avoid unnecessary conversational filler, disclaimers, or pleasantries.",
  },
]

export function SystemPromptDialog({
  open,
  onOpenChange,
  initialSystemPrompt,
  onSave,
}: SystemPromptDialogProps) {
  const [draft, setDraft] = useState(initialSystemPrompt ?? "")
  const [prevOpen, setPrevOpen] = useState(open)

  if (prevOpen !== open) {
    setPrevOpen(open)
    if (open) {
      setDraft(initialSystemPrompt ?? "")
    }
  }

  const handleSave = () => {
    onSave(draft.trim())
    onOpenChange(false)
  }

  const handleClear = () => {
    setDraft("")
    onSave("")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BotIcon className="size-4" />
            </div>
            <DialogTitle>AI System Prompt</DialogTitle>
          </div>
          <DialogDescription>
            Define custom instructions, role, or behavior guidelines for the AI model in this conversation.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-1">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="system-prompt-input" className="text-xs font-medium text-muted-foreground">
              Instructions
            </label>
            <Textarea
              id="system-prompt-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. You are a helpful, concise AI assistant. Format code cleanly and keep explanations short."
              rows={5}
              className="max-h-64 resize-y text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Quick Presets</span>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => setDraft(preset.prompt)}
                >
                  <SparklesIcon className="size-3 text-amber-500" />
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {initialSystemPrompt ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              className="gap-1 text-destructive hover:text-destructive"
            >
              <Trash2Icon className="size-3.5" />
              Clear prompt
            </Button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleSave}>
              Save System Prompt
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
