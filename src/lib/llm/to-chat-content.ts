import { db } from "@/lib/db/schema"
import type { MessageContentPart } from "@/lib/db/schema"
import type { ChatMessageContentPart } from "@/lib/llm/types"

export async function toChatContent(parts: MessageContentPart[]): Promise<string | ChatMessageContentPart[]> {
  if (parts.length === 1 && parts[0].type === "text") {
    return parts[0].text
  }
  const result: ChatMessageContentPart[] = []
  for (const part of parts) {
    if (part.type === "text") {
      result.push({ type: "text", text: part.text })
    } else if (part.type === "file") {
      const blob = await db.attachmentBlobs.get(part.blobId)
      result.push({ type: "text", text: `[Attached: ${part.name}]\n\`\`\`\n${blob?.data ?? ""}\n\`\`\`` })
    } else {
      const blob = await db.attachmentBlobs.get(part.blobId)
      result.push({
        type: "image_url",
        image_url: { url: `data:${part.mimeType};base64,${blob?.data ?? ""}` },
      })
    }
  }
  return result
}
