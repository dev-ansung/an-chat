import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { nanoid } from "nanoid"
import {
  PlusIcon,
  WandSparklesIcon,
  LightbulbIcon,
  ArrowUpIcon,
  SquareIcon,
  PaperclipIcon,
  ImageIcon,
  EyeIcon,
  XIcon,
} from "lucide-react"

import { createConversation } from "@/lib/db/conversations"
import imageCompression from "browser-image-compression"

import { compressImage, fileToBase64 } from "@/lib/image/compress"
import { useGenerationDefaultsStore } from "@/store/generation-defaults-store"
import { InputGroup, InputGroupTextarea } from "@/components/ui/input-group"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu"
import { ImageAttachmentPreview } from "@/components/chat/image-attachment-preview"
import type { PendingAttachment } from "@/components/chat/attachment-types"
import type { MessageContentPart } from "@/lib/db/schema"

interface ComposerProps {
  onSend: (text: string, attachments: MessageContentPart[]) => void
  isStreaming: boolean
  onStop: () => void
  modelName?: string | null
  supportsVision?: boolean
}

export function Composer({ onSend, isStreaming, onStop, modelName, supportsVision }: ComposerProps) {
  const [draft, setDraft] = useState("")
  const [thinkEnabled, setThinkEnabled] = useState(false)
  const [attachments, setAttachments] = useState<PendingAttachment[]>([])
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null)
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const generationDefaults = useGenerationDefaultsStore()

  const addFiles = (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"))
    const newAttachments: PendingAttachment[] = imageFiles.map((file) => ({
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

  const updateAttachment = (id: string, patch: Partial<PendingAttachment>) => {
    setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id))
    if (previewAttachmentId === id) {
      setPreviewAttachmentId(null)
    }
  }

  useEffect(() => {
    const timeouts = attachments.map((a) => {
      return setTimeout(async () => {
        updateAttachment(a.id, { compressing: true })
        try {
          const result = await compressImage(a.originalFile, {
            maxWidthOrHeight: a.maxDimension,
            quality: a.quality / 100,
          })
          setAttachments((prev) =>
            prev.map((cur) => {
              if (cur.id !== a.id) return cur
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
          updateAttachment(a.id, { compressing: false })
        }
      }, 200)
    })
    return () => timeouts.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachments.map((a) => `${a.id}:${a.maxDimension}:${a.quality}`).join(",")])

  const handleSend = async () => {
    const text = draft.trim()
    if (isStreaming) {
      return
    }
    if (!text && attachments.length === 0) {
      return
    }
    if (attachments.some((a) => a.compressing)) {
      return
    }

    const imageParts: MessageContentPart[] = await Promise.all(
      attachments.map(async (a) => {
        const fileForBase64 = a.compressedFile ?? a.originalFile
        const base64 = await fileToBase64(fileForBase64)
        const dims = await imageCompression
          .getDataUrlFromFile(fileForBase64)
          .then((dataUrl) => imageCompression.loadImage(dataUrl))
          .then((img) => ({ width: img.naturalWidth, height: img.naturalHeight }))
          .catch(() => ({ width: 0, height: 0 }))
        return {
          type: "image" as const,
          mimeType: fileForBase64.type,
          base64,
          width: dims.width,
          height: dims.height,
        }
      })
    )

    onSend(text, imageParts)
    setDraft("")
    attachments.forEach((a) => {
      URL.revokeObjectURL(a.originalPreviewUrl)
      if (a.compressedPreviewUrl) URL.revokeObjectURL(a.compressedPreviewUrl)
    })
    setAttachments([])
  }

  const handleNewConversation = async () => {
    const conversation = await createConversation()
    navigate(`/c/${conversation.id}`)
  }

  const previewAttachment = attachments.find((a) => a.id === previewAttachmentId) ?? null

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
              {attachments.map((a) => (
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
              ))}
            </div>
          )}

          <InputGroup className="border-none shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-none has-[[data-slot=input-group-control]:focus-visible]:ring-0">
            <InputGroupTextarea
              placeholder="Send a message to the model..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  void handleSend()
                }
              }}
              rows={2}
              className="px-0"
            />
          </InputGroup>

          <div className="mt-2 flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-full"
                    aria-label="New conversation"
                    onClick={() => void handleNewConversation()}
                  >
                    <PlusIcon className="size-4" />
                  </Button>
                }
              />
              <TooltipContent>New conversation</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Tools" disabled>
                    <WandSparklesIcon className="size-4" />
                  </Button>
                }
              />
              <TooltipContent>Tools</TooltipContent>
            </Tooltip>

            <Button
              variant={thinkEnabled ? "secondary" : "ghost"}
              size="sm"
              className="h-8 gap-1.5 rounded-full text-muted-foreground"
              onClick={() => setThinkEnabled((v) => !v)}
            >
              <LightbulbIcon className="size-4" />
              Think
            </Button>

            {supportsVision && (
              <Badge
                variant="outline"
                className="h-8 gap-1.5 rounded-full border-amber-300 bg-amber-50 px-3 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-400"
              >
                <EyeIcon className="size-4" />
                Vision
              </Badge>
            )}

            <div className="flex-1" />

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Attach">
                    <PaperclipIcon className="size-4" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                  <PaperclipIcon className="size-4" />
                  Attach file
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                  <ImageIcon className="size-4" />
                  Attach image
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  addFiles(e.target.files)
                }
                e.target.value = ""
              }}
            />

            {isStreaming ? (
              <Button size="icon" className="size-9 rounded-full" onClick={onStop} aria-label="Stop">
                <SquareIcon className="size-4" />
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
            <span>&middot; drag an image in, or paste with Ctrl/Cmd-V</span>
          </div>
        )}
      </div>

      <ImageAttachmentPreview
        attachment={previewAttachment}
        onClose={() => setPreviewAttachmentId(null)}
        onChange={(id, changes) => updateAttachment(id, changes)}
      />
    </div>
  )
}
