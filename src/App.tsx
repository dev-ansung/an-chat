import { useState, useRef, useEffect } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import imageCompression from "browser-image-compression"
import {
  PlusIcon,
  ArrowUpIcon,
  ArrowRightIcon,
  SettingsIcon,
  PaperclipIcon,
  ImageIcon,
  WandSparklesIcon,
  LightbulbIcon,
  EyeIcon,
  XIcon,
  RefreshCwIcon,
  PencilIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GaugeIcon,
  HashIcon,
  ClockIcon,
  OctagonIcon,
  ShareIcon,
  GitBranchIcon,
  CopyIcon,
  Trash2Icon,
  MoreHorizontalIcon,
} from "lucide-react"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarInset,
} from "@/components/ui/sidebar"
import {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
} from "@/components/ui/message-scroller"
import { Message, MessageAvatar, MessageContent, MessageFooter } from "@/components/ui/message"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupTextarea } from "@/components/ui/input-group"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"

// --- Static mock data (no backend, no persistence) ---

const mockConversations = [
  { id: "1", title: "Rhyming color question", active: true },
  { id: "2", title: "Debugging a Python script" },
  { id: "3", title: "Trip planning - Kyoto" },
  { id: "4", title: "Explain transformers" },
]

const mockMessages = [
  {
    id: "m1",
    role: "user" as const,
    text: "What is your favorite color?",
  },
  {
    id: "m2",
    role: "assistant" as const,
    text: "My favorite hue, without a doubt,\nIs a deep blue sky when stars come out.\nIt calms the mind, it sets the scene,\nA cosmic shade, both bold and serene.",
    model: "qwen/qwen3.5-4b",
    branch: { index: 1, total: 2 },
    stats: { speed: "35.45 tok/sec", tokens: "107 tokens", time: "0.23s", stopReason: "EOS Token Found" },
  },
  {
    id: "m3",
    role: "user" as const,
    text: "Can you attach a reference image for that shade of blue?",
    image: true,
  },
  {
    id: "m4",
    role: "assistant" as const,
    text: "Here's a swatch close to what I mean - somewhere between midnight and indigo, with just a hint of violet at the edges.",
    model: "qwen/qwen3.5-4b",
    truncated: true,
    stats: { speed: "28.11 tok/sec", tokens: "42 tokens", time: "0.09s", stopReason: "Max Tokens Reached" },
  },
  {
    id: "m5",
    role: "user" as const,
    text: "",
    image: true,
  },
  {
    id: "m6",
    role: "assistant" as const,
    text: "You ask a question about colors, I reply with song,\nOf cat and green, a simple, sweet design.\nThe kitten's fur is starkly white and black,\nWith eyes that hold a quiet, gentle crack.\nThe green behind is soft and out of focus,\nLike clouds of life where nothing is much.\nBut on the face, so small and cute,\nA kitten's gaze is always absolute.",
    model: "qwen/qwen3.5-4b",
    stats: { speed: "31.02 tok/sec", tokens: "89 tokens", time: "0.19s", stopReason: "EOS Token Found" },
  },
  {
    id: "m7",
    role: "user" as const,
    text: "Format that as a doc with headers please.",
  },
  {
    id: "m8",
    role: "assistant" as const,
    text: "# Header\n\n## Subheader\n\ncontent 123\n\n- point one\n- point two\n\n**bold** and `inline code` work too.",
    model: "qwen/qwen3.5-4b",
    stats: { speed: "34.38 tok/sec", tokens: "135 tokens", time: "15.54s", stopReason: "EOS Token Found" },
  },
]

interface Attachment {
  id: string
  name: string
  originalFile: File
  originalPreviewUrl: string
  compressedPreviewUrl: string | null
  compressedBytes: number | null
  compressing: boolean
  maxDimension: number[]
  quality: number[]
}

function StatPill({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
      <Icon className="size-3.5" />
      {children}
    </span>
  )
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  active,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  onClick?: () => void
  active?: boolean
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={active ? "secondary" : "ghost"}
            size="icon"
            className="size-7 text-muted-foreground"
            aria-label={label}
            onClick={onClick}
          >
            <Icon className="size-4" />
          </Button>
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function EditMessageForm({
  model,
  initialText,
  onSave,
  onDiscard,
}: {
  model?: string
  initialText: string
  onSave: (text: string) => void
  onDiscard: () => void
}) {
  const [text, setText] = useState(initialText)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(0, 0)
  }, [])

  return (
    <div>
      {model && <div className="mb-1 text-xs text-muted-foreground">{model}</div>}
      <InputGroup className="border-blue-500 ring-1 ring-blue-500">
        <InputGroupTextarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault()
              onDiscard()
            } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              onSave(text)
            }
          }}
          rows={4}
          className="text-sm leading-relaxed"
        />
      </InputGroup>
      <div className="mt-2 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onDiscard}>
          Discard (Esc)
        </Button>
        <Button size="sm" onClick={() => onSave(text)}>
          Save (&#8984;Enter)
        </Button>
      </div>
    </div>
  )
}

function App() {
  const [conversations, setConversations] = useState(mockConversations)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState("")
  const conversationCounter = useRef(mockConversations.length)

  const startRename = (id: string, currentTitle: string) => {
    setRenamingId(id)
    setRenameDraft(currentTitle)
  }

  const commitRename = () => {
    if (renamingId) {
      const title = renameDraft.trim()
      if (title) {
        setConversations((prev) => prev.map((c) => (c.id === renamingId ? { ...c, title } : c)))
      }
    }
    setRenamingId(null)
  }

  const duplicateConversation = (id: string) => {
    const source = conversations.find((c) => c.id === id)
    if (!source) return
    conversationCounter.current += 1
    const copy = { ...source, id: `${conversationCounter.current}`, title: `${source.title} (copy)`, active: false }
    const index = conversations.findIndex((c) => c.id === id)
    setConversations((prev) => [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)])
  }

  const deleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id))
  }

  const [messages, setMessages] = useState(mockMessages)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState(
    "message is optional, i can send image directly. the image can be dragged into text area or ctrl-v to paste in addition to attaching file dialogue"
  )
  const [thinkEnabled, setThinkEnabled] = useState(false)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null)
  const attachmentCounter = useRef(0)

  const catBlobRef = useRef<Blob | null>(null)

  const makeAttachment = (name: string): Attachment | null => {
    if (!catBlobRef.current) return null
    attachmentCounter.current += 1
    const file = new File([catBlobRef.current], name, { type: catBlobRef.current.type })
    return {
      id: `a${attachmentCounter.current}`,
      name,
      originalFile: file,
      originalPreviewUrl: URL.createObjectURL(file),
      compressedPreviewUrl: null,
      compressedBytes: null,
      compressing: false,
      maxDimension: [1568],
      quality: [80],
    }
  }

  // Seed two demo attachments (cat.png twice, standing in for two distinct
  // images) as real Files, so compression below runs against actual image
  // bytes rather than a mocked estimate - and to demonstrate multiple
  // simultaneous attachments, each independently configurable.
  useEffect(() => {
    fetch("/cat.png")
      .then((res) => res.blob())
      .then((blob) => {
        catBlobRef.current = blob
        const a1 = makeAttachment("cat.png")
        const a2 = makeAttachment("cat-2.png")
        setAttachments([a1, a2].filter((a): a is Attachment => a !== null))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const addDemoAttachment = () => {
    const next = makeAttachment(`cat-${attachmentCounter.current + 1}.png`)
    if (next) setAttachments((prev) => [...prev, next])
  }

  const updateAttachment = (id: string, patch: Partial<Attachment>) => {
    setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id))
    if (previewAttachmentId === id) setPreviewAttachmentId(null)
  }

  // Debounced real compression via browser-image-compression, re-run per
  // attachment whenever that attachment's own slider values change.
  useEffect(() => {
    const timeouts = attachments.map((a) => {
      return setTimeout(async () => {
        updateAttachment(a.id, { compressing: true })
        try {
          const compressed = await imageCompression(a.originalFile, {
            maxWidthOrHeight: a.maxDimension[0],
            initialQuality: a.quality[0] / 100,
            useWebWorker: true,
            fileType: "image/jpeg",
          })
          setAttachments((prev) =>
            prev.map((cur) => {
              if (cur.id !== a.id) return cur
              if (cur.compressedPreviewUrl) URL.revokeObjectURL(cur.compressedPreviewUrl)
              return {
                ...cur,
                compressedBytes: compressed.size,
                compressedPreviewUrl: URL.createObjectURL(compressed),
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
  }, [attachments.map((a) => `${a.id}:${a.maxDimension[0]}:${a.quality[0]}`).join(",")])

  const formatBytes = (n: number) =>
    n > 1_000_000 ? `${(n / 1_000_000).toFixed(2)} MB` : `${Math.round(n / 1000)} KB`

  const previewAttachment = attachments.find((a) => a.id === previewAttachmentId) ?? null

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="p-3">
          <Button variant="outline" className="w-full justify-start gap-2">
            <PlusIcon className="size-4" />
            New chat
          </Button>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {conversations.map((c) => (
                  <SidebarMenuItem key={c.id}>
                    {renamingId === c.id ? (
                      <Input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault()
                            commitRename()
                          } else if (e.key === "Escape") {
                            e.preventDefault()
                            setRenamingId(null)
                          }
                        }}
                        className="h-8"
                      />
                    ) : (
                      <SidebarMenuButton isActive={c.active}>{c.title}</SidebarMenuButton>
                    )}

                    {renamingId !== c.id && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <SidebarMenuAction showOnHover aria-label={`More options for ${c.title}`}>
                              <MoreHorizontalIcon />
                            </SidebarMenuAction>
                          }
                        />
                        <DropdownMenuContent align="start" side="right">
                          <DropdownMenuItem onClick={() => startRename(c.id, c.title)}>
                            <PencilIcon className="size-4" />
                            Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => duplicateConversation(c.id)}>
                            <CopyIcon className="size-4" />
                            Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => deleteConversation(c.id)}
                          >
                            <Trash2Icon className="size-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="p-3">
          <Button variant="ghost" className="w-full justify-start gap-2">
            <SettingsIcon className="size-4" />
            Settings
          </Button>
          <div className="px-2 pt-1 text-xs text-muted-foreground">
            LM Studio &middot; localhost:1234
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <div className="flex h-svh flex-col">
          <MessageScrollerProvider autoScroll>
            <MessageScroller className="flex-1">
              <MessageScrollerViewport>
                <MessageScrollerContent className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
                  {messages.map((m) => {
                    const isEditing = editingId === m.id
                    return (
                      <MessageScrollerItem key={m.id} messageId={m.id} scrollAnchor={m.role === "user"}>
                        <Message align={m.role === "user" ? "end" : "start"}>
                          {m.role === "assistant" && (
                            <MessageAvatar>
                              <Avatar>
                                <AvatarFallback>AI</AvatarFallback>
                              </Avatar>
                            </MessageAvatar>
                          )}
                          <MessageContent className={isEditing ? "w-full" : undefined}>
                            {m.image && (
                              <div
                                data-slot="message-attachment"
                                className="mb-2 size-64 overflow-hidden rounded-2xl bg-muted"
                              >
                                <img src="/cat.png" alt="" className="size-full object-cover" />
                              </div>
                            )}

                            {isEditing ? (
                              <EditMessageForm
                                model={m.role === "assistant" ? m.model : undefined}
                                initialText={m.text}
                                onSave={(text) => {
                                  setMessages((prev) =>
                                    prev.map((msg) => (msg.id === m.id ? { ...msg, text } : msg))
                                  )
                                  setEditingId(null)
                                }}
                                onDiscard={() => setEditingId(null)}
                              />
                            ) : (
                              <>
                                {m.role === "user" ? (
                                  m.text ? (
                                    <Bubble variant="default" align="end">
                                      <BubbleContent className="whitespace-pre-line">
                                        {m.text}
                                      </BubbleContent>
                                    </Bubble>
                                  ) : (
                                    <div
                                      data-slot="message-empty"
                                      className="w-fit rounded-full bg-muted px-4 py-2 text-sm text-muted-foreground italic"
                                    >
                                      No message content
                                    </div>
                                  )
                                ) : (
                                  <>
                                    <div className="text-xs text-muted-foreground">{m.model}</div>
                                    <div
                                      className="text-sm leading-relaxed
                                        [&>*:first-child]:mt-0 [&>*:last-child]:mb-0
                                        [&_p]:my-2
                                        [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:border-b [&_h1]:pb-2
                                        [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:border-b [&_h2]:pb-2
                                        [&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold
                                        [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5
                                        [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5
                                        [&_li]:my-0.5
                                        [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.85em]
                                        [&_strong]:font-semibold"
                                    >
                                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown>
                                    </div>
                                  </>
                                )}

                                {m.role === "assistant" && m.stats && (
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <StatPill icon={GaugeIcon}>{m.stats.speed}</StatPill>
                                    <StatPill icon={HashIcon}>{m.stats.tokens}</StatPill>
                                    <StatPill icon={ClockIcon}>{m.stats.time}</StatPill>
                                    <StatPill icon={OctagonIcon}>Stop reason: {m.stats.stopReason}</StatPill>
                                  </div>
                                )}

                                <MessageFooter className="mt-1 gap-0.5">
                                  {m.branch ? (
                                    <div className="mr-1 flex items-center gap-0.5 text-xs text-muted-foreground">
                                      <ActionButton icon={ChevronLeftIcon} label="Previous branch" />
                                      {m.branch.index}/{m.branch.total}
                                      <ActionButton icon={ChevronRightIcon} label="Next branch" />
                                    </div>
                                  ) : null}
                                  {m.role === "assistant" && (
                                    <ActionButton icon={RefreshCwIcon} label="Regenerate" />
                                  )}
                                  {m.role === "assistant" && (
                                    <ActionButton icon={ArrowRightIcon} label="Continue assistant message" />
                                  )}
                                  {m.text && <ActionButton icon={ShareIcon} label="Share" />}
                                  <ActionButton icon={GitBranchIcon} label="Branch chat after this message" />
                                  <ActionButton icon={CopyIcon} label="Copy" />
                                  <ActionButton icon={PencilIcon} label="Edit" onClick={() => setEditingId(m.id)} />
                                  <ActionButton icon={Trash2Icon} label="Delete" />
                                </MessageFooter>
                              </>
                            )}
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )
                  })}
                </MessageScrollerContent>
              </MessageScrollerViewport>
            </MessageScroller>
          </MessageScrollerProvider>

          <div className="border-t p-4">
            <div className="mx-auto max-w-3xl">
              <div className="rounded-xl border bg-background p-3">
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

                <InputGroup className="border-none shadow-none">
                  <InputGroupTextarea
                    placeholder="Type a message, or just send the image..."
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={2}
                    className="px-0"
                  />
                </InputGroup>

                <div className="mt-2 flex items-center gap-1">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="New">
                          <PlusIcon className="size-4" />
                        </Button>
                      }
                    />
                    <TooltipContent>New</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Tools">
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

                  <Badge
                    variant="outline"
                    className="h-8 gap-1.5 rounded-full border-amber-300 bg-amber-50 px-3 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-400"
                  >
                    <EyeIcon className="size-4" />
                    Vision
                  </Badge>

                  <div className="flex-1" />

                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <div className="relative flex size-5 items-center justify-center rounded-full border-2 border-muted">
                      <div className="absolute top-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-blue-500" />
                    </div>
                    0%
                  </div>

                  <Separator orientation="vertical" className="mx-1 h-5" />

                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Attach">
                          <PaperclipIcon className="size-4" />
                        </Button>
                      }
                    />
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={addDemoAttachment}>
                        <PaperclipIcon className="size-4" />
                        Attach file
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={addDemoAttachment}>
                        <ImageIcon className="size-4" />
                        Attach image
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button size="icon" className="size-9 rounded-full">
                    <ArrowUpIcon className="size-4" />
                  </Button>
                </div>
              </div>

              <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <Badge variant="secondary">qwen/qwen3.5-4b</Badge>
                <span>&middot; drag an image in, or paste with Ctrl/Cmd-V</span>
              </div>
            </div>
          </div>
        </div>
      </SidebarInset>

      <Dialog
        open={previewAttachment !== null}
        onOpenChange={(open) => !open && setPreviewAttachmentId(null)}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>File Preview</DialogTitle>
          </DialogHeader>

          {previewAttachment && (
            <div className="grid gap-6 sm:grid-cols-[1fr_auto]">
              <div className="space-y-5">
                <div>
                  <div className="mb-1 text-sm font-medium">{previewAttachment.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatBytes(previewAttachment.originalFile.size)} original &rarr;{" "}
                    {previewAttachment.compressing
                      ? "compressing..."
                      : previewAttachment.compressedBytes != null
                        ? formatBytes(previewAttachment.compressedBytes)
                        : "..."}{" "}
                    compressed (JPEG)
                  </div>
                </div>

                <Field>
                  <FieldLabel htmlFor="max-dimension">
                    Max dimension: {previewAttachment.maxDimension[0]}px
                  </FieldLabel>
                  <Slider
                    id="max-dimension"
                    value={previewAttachment.maxDimension}
                    onValueChange={(v) =>
                      updateAttachment(previewAttachment.id, {
                        maxDimension: Array.isArray(v) ? [...v] : [v],
                      })
                    }
                    min={256}
                    max={4032}
                    step={16}
                  />
                  <FieldDescription>
                    Images are downscaled to fit within this size before sending. Most vision models cap
                    useful detail around 1568px.
                  </FieldDescription>
                </Field>

                <Field>
                  <FieldLabel htmlFor="quality">Quality: {previewAttachment.quality[0]}%</FieldLabel>
                  <Slider
                    id="quality"
                    value={previewAttachment.quality}
                    onValueChange={(v) =>
                      updateAttachment(previewAttachment.id, {
                        quality: Array.isArray(v) ? [...v] : [v],
                      })
                    }
                    min={10}
                    max={100}
                    step={5}
                  />
                  <FieldDescription>
                    Lower quality reduces file size (and tokens sent) at the cost of visual fidelity.
                  </FieldDescription>
                </Field>

                <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                  <span className="text-muted-foreground">Compressed size</span>
                  <span className="font-medium">
                    {previewAttachment.compressing
                      ? "compressing..."
                      : previewAttachment.compressedBytes != null
                        ? formatBytes(previewAttachment.compressedBytes)
                        : "..."}
                  </span>
                </div>
              </div>

              <div className="flex size-64 items-center justify-center overflow-hidden rounded-2xl bg-muted sm:size-72">
                <img
                  src={previewAttachment.compressedPreviewUrl ?? previewAttachment.originalPreviewUrl}
                  alt=""
                  className="size-full object-cover"
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  )
}

export default App
