import { useEffect, useRef, useState } from "react"
import { nanoid } from "nanoid"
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

import { compressImage, fileToBase64 } from "@/lib/image/compress"
import { useGenerationDefaultsStore } from "@/store/generation-defaults-store"
import { InputGroup, InputGroupTextarea } from "@/components/ui/input-group"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu"
import { ImageAttachmentPreview } from "@/components/chat/image-attachment-preview"
import type { PendingAttachment, PendingImageAttachment } from "@/components/chat/attachment-types"
import type { EndpointConfig, MessageContentPart } from "@/lib/db/schema"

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
  endpoints?: EndpointConfig[]
  selectedModel?: string | null
  onSelectModel?: (model: string, endpointId?: string) => void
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
  endpoints,
  selectedModel,
  onSelectModel,
  onOpenSystemPrompt,
  systemPrompt,
}: ComposerProps) {
  const [draft, setDraft] = useState("")
  const [attachments, setAttachments] = useState<PendingAttachment[]>([])
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const generationDefaults = useGenerationDefaultsStore()

  const addImages = (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"))
    const newAttachments: PendingAttachment[] = imageFiles.map((file) => ({
      kind: "image",
      id: nanoid(),
      name: file.name,
      originalFile: file,
      originalPreviewUrl: URL.createObjectURL(file),
      compressedFile: null,
      compressedPreviewUrl: null,
      compressing: false,
      maxDimension: generationDefaults.imageMaxDimension,
      quality: generationDefaults.imageQuality,
    }))
    if (newAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...newAttachments])
    }
  }

  const addTextFiles = async (files: FileList | File[]) => {
    const newAttachments = await Promise.all(
      Array.from(files).map(async (file) => ({
        kind: "file" as const,
        id: nanoid(),
        name: file.name,
        mimeType: file.type || "text/plain",
        text: await file.text(),
      }))
    )
    if (newAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...newAttachments])
    }
  }

  const addFiles = (files: FileList | File[]) => {
    const all = Array.from(files)
    const imageFiles = all.filter((f) => f.type.startsWith("image/"))
    const textFiles = all.filter((f) => !f.type.startsWith("image/"))
    if (imageFiles.length > 0) {
      addImages(imageFiles)
    }
    if (textFiles.length > 0) {
      void addTextFiles(textFiles)
    }
  }

  const updateImageAttachment = (id: string, patch: Partial<PendingImageAttachment>) => {
    setAttachments((prev) =>
      prev.map((a) => (a.id === id && a.kind === "image" ? { ...a, ...patch } : a))
    )
  }

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id))
    if (previewAttachmentId === id) {
      setPreviewAttachmentId(null)
    }
  }

  const imageAttachments = attachments.filter((a): a is PendingImageAttachment => a.kind === "image")

  useEffect(() => {
    const timeouts = imageAttachments.map((a) => {
      return setTimeout(async () => {
        updateImageAttachment(a.id, { compressing: true })
        try {
          const result = await compressImage(a.originalFile, {
            maxWidthOrHeight: a.maxDimension,
            quality: a.quality / 100,
          })
          setAttachments((prev) =>
            prev.map((cur) => {
              if (cur.id !== a.id || cur.kind !== "image") return cur
              if (cur.compressedPreviewUrl) URL.revokeObjectURL(cur.compressedPreviewUrl)
              return {
                ...cur,
                compressedFile: result.file,
                compressedPreviewUrl: URL.createObjectURL(result.file),
                compressing: false,
              }
            })
          )
        } catch {
          updateImageAttachment(a.id, { compressing: false })
        }
      }, 200)
    })
    return () => timeouts.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageAttachments.map((a) => `${a.id}:${a.maxDimension}:${a.quality}`).join(",")])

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
    imageAttachments.forEach((a) => {
      URL.revokeObjectURL(a.originalPreviewUrl)
      if (a.compressedPreviewUrl) URL.revokeObjectURL(a.compressedPreviewUrl)
    })
    setAttachments([])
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

            {(selectedModel || (availableModels && availableModels.length > 0) || (endpoints && endpoints.length > 0)) && (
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
                  {endpoints && endpoints.length > 0 ? (
                    endpoints.map((ep) => {
                      const models = ep.availableModels?.length
                        ? ep.availableModels
                        : ep.defaultModel
                          ? [ep.defaultModel]
                          : []
                      if (models.length === 0) return null
                      return (
                        <DropdownMenuGroup key={ep.id}>
                          {endpoints.length > 1 && (
                            <DropdownMenuLabel className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {ep.name || "Endpoint"}
                            </DropdownMenuLabel>
                          )}
                          {models.map((model) => (
                            <DropdownMenuItem
                              key={`${ep.id}:${model}`}
                              onClick={() => onSelectModel?.(model, ep.id)}
                              className="flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span>{model}</span>
                              {model === selectedModel && <CheckIcon className="size-3.5" />}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuGroup>
                      )
                    })
                  ) : (
                    (availableModels && availableModels.length > 0
                      ? availableModels
                      : selectedModel
                        ? [selectedModel]
                        : []
                    ).map((model) => (
                      <DropdownMenuItem
                        key={model}
                        onClick={() => onSelectModel?.(model)}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span>{model}</span>
                        {model === selectedModel && <CheckIcon className="size-3.5" />}
                      </DropdownMenuItem>
                    ))
                  )}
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
