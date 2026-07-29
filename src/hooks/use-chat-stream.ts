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
import type { ChatCompletionMessage, ChatCompletionRequest, ChatMessageContentPart, LlmClient, StopReason } from "@/lib/llm/types"
import type { EndpointConfig, Message, MessageContentPart } from "@/lib/db/schema"

export interface StreamHandlers {
  onDelta: (text: string) => Promise<void> | void
  onDone: (data: {
    text: string
    finishReason: StopReason
    elapsedMs: number
    tokenCount: number | null
    tokensPerSecond: number | null
  }) => Promise<void> | void
  onError: (errorMsg: string, text: string) => Promise<void> | void
  onAborted: (text: string, elapsedMs: number) => Promise<void> | void
  onRetryAttempt?: (attempt: number, reason: string) => void
}

export async function processStreamCompletion(
  client: LlmClient,
  request: ChatCompletionRequest,
  retryPolicy: RetryPolicy,
  handlers: StreamHandlers,
  signal: AbortSignal,
  initialText = ""
) {
  let text = initialText
  const startedAt = Date.now()

  try {
    for await (const delta of streamWithRetry(
      client,
      request,
      retryPolicy,
      (attempt, reason) => {
        text = initialText
        handlers.onRetryAttempt?.(attempt, reason)
      },
      signal
    )) {
      if (signal.aborted) {
        break
      }
      if (delta.type === "delta" && delta.content) {
        text += delta.content
        await handlers.onDelta(text)
      } else if (delta.type === "done") {
        const elapsedMs = Date.now() - startedAt
        const tokenCount = delta.usage?.completionTokens ?? null
        const tokensPerSecond =
          tokenCount != null && elapsedMs > 0 ? tokenCount / (elapsedMs / 1000) : null
        await handlers.onDone({
          text,
          finishReason: delta.finishReason ?? "stop",
          elapsedMs,
          tokenCount,
          tokensPerSecond,
        })
      } else if (delta.type === "error") {
        await handlers.onError(delta.error ?? "Request failed", text)
      }
    }

    if (signal.aborted) {
      const elapsedMs = Date.now() - startedAt
      await handlers.onAborted(text, elapsedMs)
    }
  } catch (err) {
    if (signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      const elapsedMs = Date.now() - startedAt
      await handlers.onAborted(text, elapsedMs)
    } else {
      await handlers.onError(err instanceof Error ? err.message : "Request failed", text)
    }
  }
}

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

      try {
        await processStreamCompletion(
          openAiCompatibleClient,
          {
            baseUrl: endpoint.baseUrl,
            apiKey: endpoint.apiKey,
            model,
            messages: requestMessages,
          },
          retryPolicy,
          {
            onDelta: async (text) => {
              await updateMessage(assistantMessageId, {
                content: [{ type: "text", text }],
              })
            },
            onDone: async ({ text, finishReason, elapsedMs, tokenCount, tokensPerSecond }) => {
              await updateMessage(assistantMessageId, {
                content: [{ type: "text", text }],
                status: "complete",
                finishReason,
                generationTimeMs: elapsedMs,
                tokenCount,
                tokensPerSecond,
              })
            },
            onError: async (errorMsg, text) => {
              await updateMessage(assistantMessageId, {
                content: [{ type: "text", text: text || "" }],
                status: "error",
                finishReason: null,
              })
              toast.error(errorMsg)
            },
            onAborted: async (text, elapsedMs) => {
              await updateMessage(assistantMessageId, {
                content: [{ type: "text", text: text || "" }],
                status: "aborted",
                finishReason: "aborted",
                generationTimeMs: elapsedMs,
              })
            },
            onRetryAttempt: (_attempt, reason) => {
              if (reason === "regex-match") {
                toast.info("Response matched the retry filter, retrying...")
              } else if (reason === "timeout") {
                toast.info("Request timed out, retrying...")
              }
            },
          },
          controller.signal,
          initialText
        )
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
      const conversation = await getConversation(sibling.conversationId)
      const effectiveModel = model ?? sibling.model ?? endpoint.defaultModel ?? ""
      await updateMessage(sibling.id, { model: effectiveModel })
      await streamInto(
        sibling.id,
        buildRequestMessages(path, conversation?.systemPrompt),
        endpoint,
        retryPolicy,
        "",
        effectiveModel
      )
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
      const conversation = await getConversation(target.conversationId)
      const requestMessages = buildContinuationMessages(path, conversation?.systemPrompt)
      const existingText = getMessageText(target)
      const effectiveModel = model ?? target.model ?? endpoint.defaultModel ?? ""
      await streamInto(target.id, requestMessages, endpoint, retryPolicy, existingText, effectiveModel)
    },
    [streamInto]
  )

  return { send, retryLastMessage, regenerate, continueMessage, stop, isStreaming }
}
