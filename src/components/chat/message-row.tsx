import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { toast } from "sonner"
import {
  GaugeIcon,
  HashIcon,
  ClockIcon,
  OctagonIcon,
  RefreshCwIcon,
  ShareIcon,
  GitBranchIcon,
  CopyIcon,
  PencilIcon,
  Trash2Icon,
  PaperclipIcon,
  EyeIcon,
} from "lucide-react"

import type { Message as DbMessage, MessageContentPart } from "@/lib/db/schema"
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
} from "@/components/ui/message"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { BranchSwitcher } from "@/components/chat/branch-switcher"
import { EditMessageForm } from "@/components/chat/edit-message-form"
import { ContinueButton } from "@/components/chat/continue-button"

function StatPill({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
      <Icon className="size-3.5" />
      {children}
    </span>
  )
}

interface StatItem {
  icon: React.ComponentType<{ className?: string }>
  label: string
}

// Token count, elapsed time, and generation speed are one related metric
// group (all describe "how this response was generated") and are shown as
// segments of a single pill, always in token -> time -> rate order, rather
// than three separate pills - separate metrics that happen to update
// together read as more noise than one grouped stat does.
function StatGroup({ items }: { items: StatItem[] }) {
  if (items.length === 0) {
    return null
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
      {items.map((item, index) => (
        <span key={index} className="inline-flex items-center gap-1">
          {index > 0 && <span className="text-muted-foreground/40">&middot;</span>}
          <item.icon className="size-3.5" />
          {item.label}
        </span>
      ))}
    </span>
  )
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  onClick?: () => void
  active?: boolean
  disabled?: boolean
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
            disabled={disabled}
          >
            <Icon className="size-4" />
          </Button>
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function getText(message: DbMessage): string {
  return message.content
    .filter((part) => part.type === "text")
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")
}

// Rough, client-side-only estimate for the live ticker while a message is
// still streaming - not meant to match the server's real tokenizer, just to
// give a live sense of speed before the final persisted stats land on `done`.
const CHARS_PER_TOKEN_ESTIMATE = 4

function useTick(active: boolean, intervalMs = 100) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!active) {
      return
    }
    const id = setInterval(() => setTick((n) => n + 1), intervalMs)
    return () => clearInterval(id)
  }, [active, intervalMs])
}

function formatStats(message: DbMessage, text: string): { group: StatItem[]; stopReason: StatItem | null } {
  const isStreaming = message.status === "streaming"
  const group: StatItem[] = []

  if (isStreaming) {
    const elapsedMs = Date.now() - message.createdAt
    const elapsedS = elapsedMs / 1000
    // No real token count until the server's usage chunk lands on `done` -
    // estimate from streamed text length in the meantime, clearly marked
    // with "~" since it won't match the server's real tokenizer.
    const estimatedTokens = Math.round(text.length / CHARS_PER_TOKEN_ESTIMATE)
    const speed = elapsedS > 0.1 ? estimatedTokens / elapsedS : null

    if (estimatedTokens > 0) {
      group.push({ icon: HashIcon, label: `~${estimatedTokens} tok` })
    }
    group.push({ icon: ClockIcon, label: `${elapsedS.toFixed(1)}s` })
    if (speed != null && estimatedTokens > 0) {
      group.push({ icon: GaugeIcon, label: `~${speed.toFixed(1)} tok/s` })
    }
    return { group, stopReason: null }
  }

  const tokens = message.tokenCount
  const timeMs = message.generationTimeMs
  const speed = message.tokensPerSecond

  if (tokens != null) {
    group.push({ icon: HashIcon, label: `${tokens} tok` })
  }
  if (timeMs != null) {
    group.push({ icon: ClockIcon, label: `${(timeMs / 1000).toFixed(2)}s` })
  }
  if (speed != null) {
    group.push({ icon: GaugeIcon, label: `${speed.toFixed(1)} tok/s` })
  }

  const stopReason = message.finishReason
    ? { icon: OctagonIcon, label: `Stop reason: ${message.finishReason}` }
    : null

  return { group, stopReason }
}

export interface MessageRowProps {
  message: DbMessage
  isEditing?: boolean
  onStartEdit?: (messageId: string) => void
  onSaveEdit?: (messageId: string, text: string) => void
  onDiscardEdit?: () => void
  onDelete?: (messageId: string) => void
  onRegenerate?: (messageId: string) => void
  onContinue?: (messageId: string) => void
  onExport?: (messageId: string) => void
  onBranch?: (messageId: string) => void
  siblingIndex?: number
  siblingTotal?: number
  onPrevBranch?: (messageId: string) => void
  onNextBranch?: (messageId: string) => void
  onOpenSystemPrompt?: () => void
  onPreviewAttachment?: (part: MessageContentPart) => void
}

export function MessageRow({
  message,
  isEditing,
  onStartEdit,
  onSaveEdit,
  onDiscardEdit,
  onDelete,
  onRegenerate,
  onContinue,
  onExport,
  onBranch,
  siblingIndex = 1,
  siblingTotal = 1,
  onPrevBranch,
  onNextBranch,
  onOpenSystemPrompt,
  onPreviewAttachment,
}: MessageRowProps) {
  const text = getText(message)
  const hasImage = message.content.some((part) => part.type === "image")
  const fileParts = message.content.filter((part) => part.type === "file")
  useTick(message.status === "streaming")
  const { group: statGroup, stopReason } = formatStats(message, text)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Copied to clipboard")
    } catch {
      toast.error("Failed to copy")
    }
  }

  return (
    <Message align={message.role === "user" ? "end" : "start"}>
      {message.role === "assistant" && (
        <MessageAvatar>
          <Tooltip>
            <TooltipTrigger
              render={
                <Avatar
                  className={cn(
                    "transition-transform hover:scale-105 cursor-pointer",
                    onOpenSystemPrompt && "hover:ring-2 hover:ring-primary/40"
                  )}
                  onClick={onOpenSystemPrompt}
                >
                  <AvatarFallback className="bg-primary/10 text-primary font-semibold text-xs">
                    AI
                  </AvatarFallback>
                </Avatar>
              }
            />
            <TooltipContent side="right">Define AI System Prompt</TooltipContent>
          </Tooltip>
        </MessageAvatar>
      )}
      <MessageContent className={isEditing ? "w-full" : undefined}>
        {hasImage && (
          <div data-slot="message-attachment" className="mb-2 flex flex-wrap gap-2">
            {message.content
              .filter((part) => part.type === "image")
              .map((part, index) =>
                part.type === "image" ? (
                  <button
                    key={index}
                    type="button"
                    onClick={() => onPreviewAttachment?.(part)}
                    className="group relative block overflow-hidden rounded-2xl border bg-muted transition-all hover:ring-2 hover:ring-primary/40 focus:outline-none cursor-pointer"
                    aria-label="Preview image"
                  >
                    <img
                      src={`data:${part.mimeType};base64,${part.base64}`}
                      alt="Attached image"
                      className="size-32 object-cover transition-transform group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                      <EyeIcon className="size-5 text-white" />
                    </div>
                  </button>
                ) : null
              )}
          </div>
        )}

        {fileParts.length > 0 && (
          <div data-slot="message-attachment" className="mb-2 flex flex-wrap gap-2">
            {fileParts.map((part, index) =>
              part.type === "file" ? (
                <button
                  key={index}
                  type="button"
                  onClick={() => onPreviewAttachment?.(part)}
                  className="flex items-center gap-1.5 rounded-lg border bg-muted px-2.5 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer"
                  aria-label={`Preview ${part.name}`}
                >
                  <PaperclipIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="max-w-48 truncate">{part.name}</span>
                  <EyeIcon className="size-3 text-muted-foreground/60" />
                </button>
              ) : null
            )}
          </div>
        )}

        {isEditing ? (
          <EditMessageForm
            model={message.role === "assistant" ? message.model : undefined}
            initialText={text}
            onSave={(newText) => onSaveEdit?.(message.id, newText)}
            onDiscard={() => onDiscardEdit?.()}
          />
        ) : (
          <>
            {message.role === "user" ? (
              text ? (
                <Bubble variant="default" align="end">
                  <BubbleContent className="whitespace-pre-line">{text}</BubbleContent>
                </Bubble>
              ) : hasImage ? null : (
                <div
                  data-slot="message-empty"
                  className="w-fit rounded-full bg-muted px-4 py-2 text-sm text-muted-foreground italic"
                >
                  No message content
                </div>
              )
            ) : (
              <>
                {message.model && <div className="text-xs text-muted-foreground">{message.model}</div>}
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
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
                </div>
              </>
            )}

            {message.role === "assistant" && (statGroup.length > 0 || stopReason) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <StatGroup items={statGroup} />
                {stopReason && (
                  <StatPill icon={stopReason.icon}>{stopReason.label}</StatPill>
                )}
              </div>
            )}

            <MessageFooter className="mt-1 gap-0.5">
              <BranchSwitcher
                index={siblingIndex}
                total={siblingTotal}
                onPrevious={() => onPrevBranch?.(message.id)}
                onNext={() => onNextBranch?.(message.id)}
              />
              {message.role === "assistant" && (
                <ActionButton
                  icon={RefreshCwIcon}
                  label="Regenerate"
                  onClick={() => onRegenerate?.(message.id)}
                  disabled={!onRegenerate}
                />
              )}
              {message.role === "assistant" && (
                <ContinueButton onClick={() => onContinue?.(message.id)} disabled={!onContinue} />
              )}
              {text && (
                <ActionButton
                  icon={ShareIcon}
                  label="Export"
                  onClick={() => onExport?.(message.id)}
                  disabled={!onExport}
                />
              )}
              <ActionButton
                icon={GitBranchIcon}
                label="Branch chat after this message"
                onClick={() => onBranch?.(message.id)}
                disabled={!onBranch}
              />
              <ActionButton icon={CopyIcon} label="Copy" onClick={handleCopy} />
              <ActionButton
                icon={PencilIcon}
                label="Edit"
                onClick={() => onStartEdit?.(message.id)}
                disabled={!onStartEdit}
              />
              <ActionButton
                icon={Trash2Icon}
                label="Delete"
                onClick={() => onDelete?.(message.id)}
                disabled={!onDelete}
              />
            </MessageFooter>
          </>
        )}
      </MessageContent>
    </Message>
  )
}
