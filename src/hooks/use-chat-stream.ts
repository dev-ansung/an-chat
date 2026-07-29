import { useCallback, useRef, useState } from "react"
import { toast } from "sonner"

import {
  appendMessage,
  getPathToLeaf,
  regenerateMessage,
  setActiveLeaf,
  updateMessage,
} from "@/lib/db/messages"
import { getConversation, updateConversation } from "@/lib/db/conversations"
import { openAiCompatibleClient } from "@/lib/llm/openai-compatible-client"
import { streamWithRetry, type RetryPolicy } from "@/lib/llm/retry"
import { buildContinuationMessages, getMessageText } from "@/lib/llm/continuation"
import type { ChatCompletionMessage, ChatMessageContentPart } from "@/lib/llm/types"
import type { EndpointConfig, Message, MessageContentPart } from "@/lib/db/schema"

function toChatContent(parts: MessageContentPart[]): string | ChatMessageContentPart[] {
  if (parts.length === 1 && parts[0].type === "text") {
    return parts[0].text
  }
  return parts.map((part): ChatMessageContentPart => {
    if (part.type === "text") {
      return { type: "text", text: part.text }
    }
    if (part.type === "file") {
      return { type: "text", text: `[Attached: ${part.name}]\n\`\`\`\n${part.text}\n\`\`\`` }
    }
    return {
      type: "image_url",
      image_url: { url: `data:${part.mimeType};base64,${part.base64}` },
    }
  })
}

function buildRequestMessages(path: Message[], systemPrompt?: string | null): ChatCompletionMessage[] {
  const requestMessages: ChatCompletionMessage[] = []
  if (systemPrompt && systemPrompt.trim()) {
    requestMessages.push({
      role: "system",
      content: systemPrompt.trim(),
    })
  }
  for (const message of path) {
    requestMessages.push({
      role: message.role,
      content: toChatContent(message.content),
    })
  }
  return requestMessages
}

interface SendOptions {
  conversationId: string
  parentId: string | null
  content: MessageContentPart[]
  endpoint: EndpointConfig
  retryPolicy: RetryPolicy
  model?: string | null
}

interface RegenerateOptions {
  messageId: string
  endpoint: EndpointConfig
  retryPolicy: RetryPolicy
  model?: string | null
}

interface ContinueOptions {
  messageId: string
  endpoint: EndpointConfig
  retryPolicy: RetryPolicy
  model?: string | null
}

interface RetryLastMessageOptions {
  conversationId: string
  userMessageId: string
  endpoint: EndpointConfig
  retryPolicy: RetryPolicy
  model?: string | null
}

export function useChatStream() {
  const [isStreaming, setIsStreaming] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const streamInto = useCallback(
    async (
      assistantMessageId: string,
      requestMessages: ChatCompletionMessage[],
      endpoint: EndpointConfig,
      retryPolicy: RetryPolicy,
      initialText = "",
      modelOverride?: string | null
    ) => {
      const model = modelOverride ?? endpoint.defaultModel ?? ""

      setIsStreaming(true)
      const controller = new AbortController()
      abortRef.current = controller

      let text = initialText
      const startedAt = Date.now()

      try {
        for await (const delta of streamWithRetry(
          openAiCompatibleClient,
          {
            baseUrl: endpoint.baseUrl,
            apiKey: endpoint.apiKey,
            model,
            messages: requestMessages,
          },
          retryPolicy,
          (_attempt, reason) => {
            if (reason === "regex-match") {
              toast.info("Response matched the retry filter, retrying...")
            } else if (reason === "timeout") {
              toast.info("Request timed out, retrying...")
            }
            text = initialText
          },
          controller.signal
        )) {
          if (controller.signal.aborted) {
            break
          }
          if (delta.type === "delta" && delta.content) {
            text += delta.content
            await updateMessage(assistantMessageId, {
              content: [{ type: "text", text }],
            })
          } else if (delta.type === "done") {
            const elapsedMs = Date.now() - startedAt
            const tokenCount = delta.usage?.completionTokens ?? null
            const tokensPerSecond =
              tokenCount != null && elapsedMs > 0 ? tokenCount / (elapsedMs / 1000) : null
            await updateMessage(assistantMessageId, {
              content: [{ type: "text", text }],
              status: "complete",
              finishReason: delta.finishReason ?? "stop",
              generationTimeMs: elapsedMs,
              tokenCount,
              tokensPerSecond,
            })
          } else if (delta.type === "error") {
            await updateMessage(assistantMessageId, {
              content: [{ type: "text", text: text || "" }],
              status: "error",
              finishReason: null,
            })
            toast.error(delta.error ?? "Request failed")
          }
        }

        if (controller.signal.aborted) {
          const elapsedMs = Date.now() - startedAt
          await updateMessage(assistantMessageId, {
            content: [{ type: "text", text: text || "" }],
            status: "aborted",
            finishReason: "aborted",
            generationTimeMs: elapsedMs,
          })
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
          const elapsedMs = Date.now() - startedAt
          await updateMessage(assistantMessageId, {
            content: [{ type: "text", text: text || "" }],
            status: "aborted",
            finishReason: "aborted",
            generationTimeMs: elapsedMs,
          })
        } else {
          await updateMessage(assistantMessageId, {
            content: [{ type: "text", text: text || "" }],
            status: "error",
            finishReason: null,
          })
          toast.error(err instanceof Error ? err.message : "Request failed")
        }
      } finally {
        setIsStreaming(false)
        abortRef.current = null
      }
    },
    []
  )

  const appendAssistantAndStream = useCallback(
    async (
      conversationId: string,
      userMessageId: string,
      endpoint: EndpointConfig,
      retryPolicy: RetryPolicy,
      modelOverride?: string | null
    ) => {
      const conversation = await getConversation(conversationId)
      const path = await getPathToLeaf(userMessageId)
      const model = modelOverride ?? endpoint.defaultModel ?? ""

      const assistantMessage = await appendMessage(
        conversationId,
        userMessageId,
        "assistant",
        [{ type: "text", text: "" }],
        { status: "streaming", model }
      )
      await setActiveLeaf(conversationId, assistantMessage.id)

      await streamInto(
        assistantMessage.id,
        buildRequestMessages(path, conversation?.systemPrompt),
        endpoint,
        retryPolicy,
        "",
        model
      )
    },
    [streamInto]
  )

  const send = useCallback(
    async ({ conversationId, parentId, content, endpoint, retryPolicy, model }: SendOptions) => {
      const userMessage = await appendMessage(conversationId, parentId, "user", content)
      await setActiveLeaf(conversationId, userMessage.id)

      const conversation = await getConversation(conversationId)
      if (conversation?.title === "New chat") {
        const firstText = content.find((part) => part.type === "text")
        if (firstText && firstText.type === "text" && firstText.text.trim()) {
          await updateConversation(conversationId, {
            title: firstText.text.trim().slice(0, 60),
          })
        }
      }

      await appendAssistantAndStream(conversationId, userMessage.id, endpoint, retryPolicy, model)
    },
    [appendAssistantAndStream]
  )

  const retryLastMessage = useCallback(
    async ({ conversationId, userMessageId, endpoint, retryPolicy, model }: RetryLastMessageOptions) => {
      await appendAssistantAndStream(conversationId, userMessageId, endpoint, retryPolicy, model)
    },
    [appendAssistantAndStream]
  )

  const regenerate = useCallback(
    async ({ messageId, endpoint, retryPolicy, model }: RegenerateOptions) => {
      const sibling = await regenerateMessage(messageId)
      const path = await getPathToLeaf(sibling.parentId)
      const effectiveModel = model ?? sibling.model ?? endpoint.defaultModel ?? ""
      await updateMessage(sibling.id, { model: effectiveModel })
      await streamInto(sibling.id, buildRequestMessages(path), endpoint, retryPolicy, "", effectiveModel)
    },
    [streamInto]
  )

  const continueMessage = useCallback(
    async ({ messageId, endpoint, retryPolicy, model }: ContinueOptions) => {
      const path = await getPathToLeaf(messageId)
      const target = path[path.length - 1]
      if (!target || target.role !== "assistant") {
        return
      }
      const requestMessages = buildContinuationMessages(path)
      const existingText = getMessageText(target)
      const effectiveModel = model ?? target.model ?? endpoint.defaultModel ?? ""
      await streamInto(target.id, requestMessages, endpoint, retryPolicy, existingText, effectiveModel)
    },
    [streamInto]
  )

  return { send, retryLastMessage, regenerate, continueMessage, stop, isStreaming }
}
