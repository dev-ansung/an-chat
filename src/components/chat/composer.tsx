import { useRef, useState } from "react"
import {
  PlusIcon,
  ArrowUpIcon,
  SquareIcon,
  PaperclipIcon,
  ImageIcon,
  EyeIcon,
  XIcon,
  RefreshCwIcon,
  ChevronDownIcon,
  CheckIcon,
  BotIcon,
  CpuIcon,
} from "lucide-react"

import imageCompression from "browser-image-compression"

import { fileToBase64 } from "@/lib/image/compress"
import { InputGroup, InputGroupTextarea } from "@/components/ui/input-group"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu"
import { ImageAttachmentPreview } from "@/components/chat/image-attachment-preview"
import type { MessageContentPart } from "@/lib/db/schema"
import { useComposerAttachments } from "@/hooks/use-composer-attachments"

// Files are inlined as text at send time, so restrict the picker to formats
// that read sensibly as UTF-8 text - binary formats like PDF are out of scope.
const TEXT_FILE_ACCEPT =
  "text/*,.md,.markdown,.json,.csv,.tsv,.yaml,.yml,.xml,.log,.ts,.tsx,.js,.jsx,.py,.rb,.go,.rs,.java,.c,.cpp,.h,.css,.html,.sh"

interface ComposerProps {
  onSend: (text: string, attachments: MessageContentPart[]) => void
  isStreaming: boolean
  onStop: () => void
  modelName?: string | null
  supportsVision?: boolean
  lastMessageRole?: "user" | "assistant" | "system"
  onRetryLastMessage?: () => void
  availableModels?: string[]
  selectedModel?: string | null
  onSelectModel?: (model: string) => void
  onOpenSystemPrompt?: () => void
  systemPrompt?: string | null
}

export function Composer({
  onSend,
  isStreaming,
  onStop,
  modelName,
  supportsVision,
  lastMessageRole,
  onRetryLastMessage,
  availableModels,
  selectedModel,
  onSelectModel,
  onOpenSystemPrompt,
  systemPrompt,
}: ComposerProps) {
  const [draft, setDraft] = useState("")
  const {
    attachments,
    imageAttachments,
    previewAttachmentId,
    setPreviewAttachmentId,
    addImages,
    addTextFiles,
    addFiles,
    updateImageAttachment,
    removeAttachment,
    clearAttachments,
  } = useComposerAttachments()
  const imageInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleSend = async () => {
    const text = draft.trim()
    if (isStreaming) {
      return
    }
    if (!text && attachments.length === 0) {
      return
    }
    if (imageAttachments.some((a) => a.compressing)) {
      return
    }

    const contentParts: MessageContentPart[] = await Promise.all(
      attachments.map(async (a): Promise<MessageContentPart> => {
        if (a.kind === "file") {
          return { type: "file", name: a.name, mimeType: a.mimeType, text: a.text }
        }
        const fileForBase64 = a.compressedFile ?? a.originalFile
        const base64 = await fileToBase64(fileForBase64)
        const dims = await imageCompression
          .getDataUrlFromFile(fileForBase64)
          .then((dataUrl) => imageCompression.loadImage(dataUrl))
          .then((img) => ({ width: img.naturalWidth, height: img.naturalHeight }))
          .catch(() => ({ width: 0, height: 0 }))
        return {
          type: "image",
          mimeType: fileForBase64.type,
          base64,
          width: dims.width,
          height: dims.height,
        }
      })
    )

    onSend(text, contentParts)
    setDraft("")
    clearAttachments()
  }

  const previewAttachment =
    imageAttachments.find((a) => a.id === previewAttachmentId) ?? null

  const isRetryableUserMessage =
    !isStreaming && draft.trim() === "" && attachments.length === 0 && lastMessageRole === "user"

  return (
    <div className="border-t p-4">
      <div className="mx-auto max-w-3xl">
        <div
          className="rounded-xl border bg-background p-3"
          onDragOver={(e) => {
            e.preventDefault()
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (e.dataTransfer.files.length > 0) {
              addFiles(e.dataTransfer.files)
            }
          }}
          onPaste={(e) => {
            const items = e.clipboardData?.items
            if (!items) return
            const files: File[] = []
            for (const item of items) {
              if (item.kind === "file") {
                const file = item.getAsFile()
                if (file) files.push(file)
              }
            }
            if (files.length > 0) {
              addFiles(files)
            }
          }}
        >
          {attachments.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {attachments.map((a) =>
                a.kind === "image" ? (
                  <div key={a.id} className="relative inline-block">
                    <button
                      type="button"
                      onClick={() => setPreviewAttachmentId(a.id)}
                      className="block size-20 overflow-hidden rounded-lg bg-muted transition-opacity hover:opacity-80"
                    >
                      <img
                        src={a.compressedPreviewUrl ?? a.originalPreviewUrl}
                        alt=""
                        className="size-full object-cover"
                      />
                    </button>
                    <Button
                      variant="secondary"
                      size="icon"
                      className="absolute -top-2 -right-2 size-5 rounded-full shadow"
                      aria-label={`Remove ${a.name}`}
                      onClick={() => removeAttachment(a.id)}
                    >
                      <XIcon className="size-3" />
                    </Button>
                  </div>
                ) : (
                  <div
                    key={a.id}
                    className="relative flex items-center gap-1.5 rounded-lg border bg-muted px-2.5 py-1.5 pr-6 text-sm"
                  >
                    <PaperclipIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="max-w-40 truncate">{a.name}</span>
                    <Button
                      variant="secondary"
                      size="icon"
                      className="absolute -top-2 -right-2 size-5 rounded-full shadow"
                      aria-label={`Remove ${a.name}`}
                      onClick={() => removeAttachment(a.id)}
                    >
                      <XIcon className="size-3" />
                    </Button>
                  </div>
                )
              )}
            </div>
          )}

          <InputGroup className="border-none shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-none has-[[data-slot=input-group-control]:focus-visible]:ring-0">
            <InputGroupTextarea
              placeholder="Send a message to the model (Cmd+Enter to send)..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  if (isRetryableUserMessage) {
                    onRetryLastMessage?.()
                  } else {
                    void handleSend()
                  }
                }
              }}
              rows={2}
              className="px-0"
            />
          </InputGroup>

          <div className="mt-2 flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Attach">
                    <PlusIcon className="size-4" />
                  </Button>
                }
              />
              <DropdownMenuContent align="start">
                <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                  <PaperclipIcon className="size-4" />
                  Attach file
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => imageInputRef.current?.click()}>
                  <ImageIcon className="size-4" />
                  Attach image
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  addImages(e.target.files)
                }
                e.target.value = ""
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept={TEXT_FILE_ACCEPT}
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void addTextFiles(e.target.files)
                }
                e.target.value = ""
              }}
            />

            {supportsVision && (
              <Badge
                variant="outline"
                className="h-8 gap-1.5 rounded-full border-amber-300 bg-amber-50 px-3 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-400"
              >
                <EyeIcon className="size-4" />
                Vision
              </Badge>
            )}

            {(selectedModel || (availableModels && availableModels.length > 0)) && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 rounded-full text-xs font-medium cursor-pointer"
                      aria-label="Select model"
                    >
                      <CpuIcon className="size-3.5 text-muted-foreground" />
                      <span className="max-w-44 truncate">{selectedModel ?? "Select model"}</span>
                      <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                    </Button>
                  }
                />
                <DropdownMenuContent align="start">
                  {(availableModels && availableModels.length > 0
                    ? availableModels
                    : selectedModel
                      ? [selectedModel]
                      : []
                  ).map((model) => (
                    <DropdownMenuItem
                      key={model}
                      onClick={() => onSelectModel?.(model)}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>{model}</span>
                      {model === selectedModel && <CheckIcon className="size-3.5" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant={systemPrompt ? "secondary" : "ghost"}
                    size="sm"
                    className={cn(
                      "h-8 gap-1.5 rounded-full text-xs",
                      systemPrompt
                        ? "border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 dark:bg-primary/20"
                        : "text-muted-foreground"
                    )}
                    onClick={onOpenSystemPrompt}
                    aria-label="Set AI system prompt"
                  >
                    <BotIcon className="size-3.5" />
                    <span>{systemPrompt ? "System prompt active" : "System prompt"}</span>
                  </Button>
                }
              />
              <TooltipContent side="top">
                {systemPrompt ? `System prompt active: "${systemPrompt.slice(0, 40)}..."` : "Click to define AI system prompt"}
              </TooltipContent>
            </Tooltip>

            <div className="flex-1" />

            {isStreaming ? (
              <Button size="icon" className="size-9 rounded-full" onClick={onStop} aria-label="Stop">
                <SquareIcon className="size-4" />
              </Button>
            ) : isRetryableUserMessage ? (
              <Button
                size="icon"
                className="size-9 rounded-full"
                onClick={() => onRetryLastMessage?.()}
                aria-label="Regenerate"
              >
                <RefreshCwIcon className="size-4" />
              </Button>
            ) : (
              <Button
                size="icon"
                className="size-9 rounded-full"
                onClick={() => void handleSend()}
                aria-label="Send"
              >
                <ArrowUpIcon className="size-4" />
              </Button>
            )}
          </div>
        </div>

        {modelName && (
          <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Badge variant="secondary">{modelName}</Badge>
            <span>&middot; Cmd+Enter to send &middot; drag a file or image in, or paste with Ctrl/Cmd-V</span>
          </div>
        )}
      </div>

      <ImageAttachmentPreview
        attachment={previewAttachment}
        onClose={() => setPreviewAttachmentId(null)}
        onChange={(id, changes) => updateImageAttachment(id, changes)}
      />
    </div>
  )
}
