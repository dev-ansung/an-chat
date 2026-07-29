import type { ChatCompletionMessage } from "@/lib/llm/types"
import type { Message } from "@/lib/db/schema"
import { toChatContent } from "@/lib/llm/to-chat-content"

export async function buildContinuationMessages(
  path: Message[],
  systemPrompt?: string | null
): Promise<ChatCompletionMessage[]> {
  const requestMessages: ChatCompletionMessage[] = []
  if (systemPrompt && systemPrompt.trim()) {
    requestMessages.push({
      role: "system",
      content: systemPrompt.trim(),
    })
  }

  const base = await Promise.all(
    path.map(async (message) => ({
      role: message.role,
      content: await toChatContent(message.content),
    }))
  )

  const lastMessage = path[path.length - 1]
  if (!lastMessage || lastMessage.role !== "assistant") {
    return [...requestMessages, ...base]
  }

  return [
    ...requestMessages,
    ...base,
    {
      role: "assistant" as const,
      content: await toChatContent(lastMessage.content),
    },
  ]
}

export function getMessageText(message: Message): string {
  return message.content
    .filter((part) => part.type === "text")
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")
}
