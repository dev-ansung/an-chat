import type { ChatCompletionMessage, ChatMessageContentPart } from "@/lib/llm/types"
import type { Message, MessageContentPart } from "@/lib/db/schema"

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

export function buildContinuationMessages(path: Message[]): ChatCompletionMessage[] {
  const base = path.map((message) => ({
    role: message.role,
    content: toChatContent(message.content),
  }))

  const lastMessage = path[path.length - 1]
  if (!lastMessage || lastMessage.role !== "assistant") {
    return base
  }

  return [
    ...base,
    {
      role: "assistant" as const,
      content: toChatContent(lastMessage.content),
    },
  ]
}

export function getMessageText(message: Message): string {
  return message.content
    .filter((part) => part.type === "text")
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")
}
