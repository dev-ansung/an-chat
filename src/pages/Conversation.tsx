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
  getSiblings,
  restoreDeletedSubtree,
  setActiveLeaf,
} from "@/lib/db/messages"
import type { MessageContentPart } from "@/lib/db/schema"

export default function Conversation() {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const conversation = useConversation(conversationId)
  const branch = useActiveBranch(conversation?.activeLeafId)
  const { send, regenerate, continueMessage, stop, isStreaming } = useChatStream()
  const activeEndpoint = useSettingsStore((state) => state.activeEndpoint)
  const loaded = useSettingsStore((state) => state.loaded)
  const refresh = useSettingsStore((state) => state.refresh)
  const retryPolicy = useRetryFilterStore()
  const [editingId, setEditingId] = useState<string | null>(null)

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

  const handleSend = (text: string, imageParts: MessageContentPart[]) => {
    if (!conversationId) {
      return
    }
    if (!activeEndpoint) {
      toast.error("Configure an endpoint in Settings before sending a message")
      return
    }

    const parentId = branch.length > 0 ? branch[branch.length - 1].message.id : null
    const content: MessageContentPart[] = [
      ...(text ? [{ type: "text" as const, text }] : []),
      ...imageParts,
    ]

    void send({ conversationId, parentId, content, endpoint: activeEndpoint, retryPolicy })
  }

  const handleStartEdit = (messageId: string) => setEditingId(messageId)
  const handleDiscardEdit = () => setEditingId(null)

  const handleSaveEdit = async (messageId: string, text: string) => {
    await editMessage(messageId, [{ type: "text", text }])
    setEditingId(null)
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

  const handleRegenerate = (messageId: string) => {
    if (!activeEndpoint) {
      toast.error("Configure an endpoint in Settings before regenerating")
      return
    }
    void regenerate({ messageId, endpoint: activeEndpoint, retryPolicy })
  }

  const handleContinue = (messageId: string) => {
    if (!activeEndpoint) {
      toast.error("Configure an endpoint in Settings before continuing")
      return
    }
    void continueMessage({ messageId, endpoint: activeEndpoint, retryPolicy })
  }

  const navigateBranch = async (messageId: string, direction: -1 | 1) => {
    if (!conversationId) {
      return
    }
    const siblings = await getSiblings(messageId)
    const currentIndex = siblings.findIndex((s) => s.id === messageId)
    if (currentIndex < 0) {
      return
    }
    const targetIndex = currentIndex + direction
    if (targetIndex < 0 || targetIndex >= siblings.length) {
      return
    }
    const target = siblings[targetIndex]
    const leafId = await findDeepestLeaf(conversationId, target.id)

    await setActiveLeaf(conversationId, leafId)
  }

  const handlePrevBranch = (messageId: string) => void navigateBranch(messageId, -1)
  const handleNextBranch = (messageId: string) => void navigateBranch(messageId, 1)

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
        onPrevBranch={handlePrevBranch}
        onNextBranch={handleNextBranch}
      />
      <Composer
        onSend={handleSend}
        isStreaming={isStreaming}
        onStop={stop}
        modelName={activeEndpoint?.defaultModel}
        supportsVision={
          !!activeEndpoint?.defaultModel &&
          !!activeEndpoint.visionModels?.includes(activeEndpoint.defaultModel)
        }
      />
    </div>
  )
}
