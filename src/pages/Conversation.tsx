import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { toast } from "sonner"

import { useConversation } from "@/hooks/use-conversation"
import { useActiveBranch } from "@/hooks/use-active-branch"
import { useChatStream } from "@/hooks/use-chat-stream"
import { useSettingsStore } from "@/store/settings-store"
import { useRetryFilterStore } from "@/store/retry-filter-store"
import { MessageThread } from "@/components/chat/message-thread"
import { Composer } from "@/components/chat/composer"
import {
  deleteMessageAndDescendants,
  editMessage,
  findDeepestLeaf,
  getPathToLeaf,
  getSiblings,
  restoreDeletedSubtree,
  setActiveLeaf,
} from "@/lib/db/messages"
import { forkConversationFromMessage, updateConversation } from "@/lib/db/conversations"
import type { MessageContentPart } from "@/lib/db/schema"

import { SystemPromptDialog } from "@/components/chat/system-prompt-dialog"
import { AttachmentPreviewDialog } from "@/components/chat/attachment-preview-dialog"

export default function Conversation() {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const conversation = useConversation(conversationId)
  const branch = useActiveBranch(conversation?.activeLeafId)
  const { send, retryLastMessage, regenerate, continueMessage, stop, isStreaming } = useChatStream()
  const activeEndpoint = useSettingsStore((state) => state.activeEndpoint)
  const endpoints = useSettingsStore((state) => state.endpoints)
  const loaded = useSettingsStore((state) => state.loaded)
  const refresh = useSettingsStore((state) => state.refresh)
  const retryPolicy = useRetryFilterStore()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [systemPromptOpen, setSystemPromptOpen] = useState(false)
  const [previewAttachment, setPreviewAttachment] = useState<MessageContentPart | null>(null)

  useEffect(() => {
    if (!loaded) {
      void refresh()
    }
  }, [loaded, refresh])

  // useConversation briefly returns undefined while the query is still
  // resolving, same as it does when the conversation genuinely doesn't
  // exist (deleted from another tab, stale link, etc.) - give the query a
  // tick to settle before treating undefined as "not found" and redirecting,
  // so we don't bounce away during the normal initial-load flicker.
  useEffect(() => {
    if (!conversationId || conversation !== undefined) {
      return
    }
    const timeout = setTimeout(() => {
      navigate("/", { replace: true })
    }, 300)
    return () => clearTimeout(timeout)
  }, [conversationId, conversation, navigate])

  // Get models across all endpoints for selector fallback
  const availableModels = activeEndpoint?.availableModels ?? []
  const effectiveModel =
    conversation?.modelOverride ?? activeEndpoint?.defaultModel ?? availableModels[0] ?? null

  const effectiveEndpoint =
    endpoints.find((e) => e.id === conversation?.endpointConfigId) ??
    endpoints.find(
      (e) => e.availableModels?.includes(effectiveModel ?? "") || e.defaultModel === effectiveModel
    ) ??
    activeEndpoint

  const handleSelectModel = async (model: string, endpointId?: string) => {
    if (!conversationId) return
    const targetEndpointId =
      endpointId ??
      endpoints.find((e) => e.availableModels?.includes(model) || e.defaultModel === model)?.id
    await updateConversation(conversationId, {
      modelOverride: model,
      endpointConfigId: targetEndpointId,
    })
  }

  const handleSaveSystemPrompt = async (prompt: string) => {
    if (!conversationId) return
    await updateConversation(conversationId, { systemPrompt: prompt })
    toast.success(prompt ? "System prompt updated" : "System prompt cleared")
  }

  const handleSend = (text: string, attachments: MessageContentPart[]) => {
    if (!conversationId) return
    const targetEndpoint = effectiveEndpoint ?? activeEndpoint
    if (!targetEndpoint) {
      toast.error("Configure an endpoint in Settings before sending")
      return
    }

    void send({
      conversationId,
      parentId: conversation?.activeLeafId ?? null,
      content: [
        ...(text ? [{ type: "text" as const, text }] : []),
        ...attachments,
      ],
      endpoint: targetEndpoint,
      retryPolicy,
      model: effectiveModel,
    })
  }

  const handleRegenerate = (assistantMessageId: string) => {
    if (!conversationId) return
    const targetEndpoint = effectiveEndpoint ?? activeEndpoint
    if (!targetEndpoint) {
      toast.error("Configure an endpoint in Settings before regenerating")
      return
    }
    void regenerate({
      messageId: assistantMessageId,
      endpoint: targetEndpoint,
      retryPolicy,
      model: effectiveModel,
    })
  }

  const handleContinue = (assistantMessageId: string) => {
    if (!conversationId) return
    const targetEndpoint = effectiveEndpoint ?? activeEndpoint
    if (!targetEndpoint) {
      toast.error("Configure an endpoint in Settings before continuing")
      return
    }
    void continueMessage({
      messageId: assistantMessageId,
      endpoint: targetEndpoint,
      retryPolicy,
      model: effectiveModel,
    })
  }

  const handleStartEdit = (messageId: string) => setEditingId(messageId)
  const handleDiscardEdit = () => setEditingId(null)

  const handleSaveEdit = async (messageId: string, text: string) => {
    if (!conversationId) return
    setEditingId(null)
    await editMessage(messageId, [{ type: "text", text }])
    toast.success("Message updated")
  }

  const handleDelete = async (messageId: string) => {
    await deleteMessageAndDescendants(messageId)
    toast("Message deleted", {
      action: {
        label: "Undo",
        onClick: () => {
          void restoreDeletedSubtree(messageId)
        },
      },
    })
  }

  const handleExport = async (messageId: string) => {
    const path = await getPathToLeaf(messageId)
    const formatted = path
      .map((m) => {
        const textParts = m.content
          .filter((p) => p.type === "text")
          .map((p) => (p as { text: string }).text)
          .join("\n")
        return `### ${m.role.toUpperCase()}\n${textParts}`
      })
      .join("\n\n")

    const blob = new Blob([formatted], { type: "text/markdown" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `chat-branch-${messageId.slice(0, 8)}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleBranch = async (messageId: string) => {
    const newConv = await forkConversationFromMessage(messageId)
    toast.success("Branch created")
    navigate(`/c/${newConv.id}`)
  }

  const navigateBranch = async (messageId: string, direction: -1 | 1) => {
    if (!conversationId) return
    const siblings = await getSiblings(messageId)
    const currentIndex = siblings.findIndex((s) => s.id === messageId)
    if (currentIndex === -1) return
    const targetIndex = currentIndex + direction
    const targetMessage = siblings[targetIndex]
    if (!targetMessage) return

    const leafId = await findDeepestLeaf(conversationId, targetMessage.id)
    await setActiveLeaf(conversationId, leafId)
  }

  const handlePrevBranch = (messageId: string) => void navigateBranch(messageId, -1)
  const handleNextBranch = (messageId: string) => void navigateBranch(messageId, 1)

  const handleRetryLastMessage = () => {
    if (!conversationId) return
    const targetEndpoint = effectiveEndpoint ?? activeEndpoint
    if (!targetEndpoint) {
      toast.error("Configure an endpoint in Settings before regenerating")
      return
    }
    const lastUserMsg = branch.at(-1)?.message
    if (!lastUserMsg || lastUserMsg.role !== "user") return
    void retryLastMessage({
      conversationId,
      userMessageId: lastUserMsg.id,
      endpoint: targetEndpoint,
      retryPolicy,
      model: effectiveModel,
    })
  }

  if (!conversationId || !conversation) {
    return null
  }

  return (
    <div className="flex h-svh flex-col">
      <MessageThread
        branch={branch}
        editingId={editingId}
        onStartEdit={handleStartEdit}
        onSaveEdit={(id, text) => void handleSaveEdit(id, text)}
        onDiscardEdit={handleDiscardEdit}
        onDelete={(id) => void handleDelete(id)}
        onRegenerate={handleRegenerate}
        onContinue={handleContinue}
        onExport={(id) => void handleExport(id)}
        onBranch={(id) => void handleBranch(id)}
        onPrevBranch={handlePrevBranch}
        onNextBranch={handleNextBranch}
        onOpenSystemPrompt={() => setSystemPromptOpen(true)}
        onPreviewAttachment={(part) => setPreviewAttachment(part)}
      />
      <Composer
        onSend={handleSend}
        isStreaming={isStreaming}
        onStop={stop}
        modelName={effectiveModel}
        supportsVision={
          !!effectiveModel &&
          !!(effectiveEndpoint ?? activeEndpoint)?.visionModels?.includes(effectiveModel)
        }
        lastMessageRole={branch.at(-1)?.message.role}
        onRetryLastMessage={handleRetryLastMessage}
        availableModels={availableModels}
        endpoints={endpoints}
        selectedModel={effectiveModel}
        onSelectModel={handleSelectModel}
        onOpenSystemPrompt={() => setSystemPromptOpen(true)}
        systemPrompt={conversation.systemPrompt}
      />
      <SystemPromptDialog
        open={systemPromptOpen}
        onOpenChange={setSystemPromptOpen}
        initialSystemPrompt={conversation.systemPrompt}
        onSave={(p) => void handleSaveSystemPrompt(p)}
      />
      <AttachmentPreviewDialog
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  )
}
