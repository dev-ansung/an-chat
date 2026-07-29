import Dexie, { type EntityTable } from "dexie"
import { nanoid } from "nanoid"

import { log } from "@/lib/logger"

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  activeLeafId: string | null
  endpointConfigId: string | null
  retryFilterId: string | null
  systemPrompt?: string | null
}

export interface AttachmentBlob {
  id: string
  kind: "image" | "file"
  mimeType: string
  data: string // base64 for images, raw text for files
  refCount: number
}

export type MessageContentPart =
  | { type: "text"; text: string }
  | { type: "image"; blobId: string; mimeType: string; width: number; height: number }
  | { type: "file"; blobId: string; name: string; mimeType: string }

export type MessageRole = "system" | "user" | "assistant"

export type MessageStatus = "complete" | "streaming" | "error" | "aborted"

export type FinishReason = "stop" | "length" | "content_filter" | "aborted" | null

export interface Message {
  id: string
  conversationId: string
  parentId: string | null
  role: MessageRole
  content: MessageContentPart[]
  createdAt: number
  status: MessageStatus
  finishReason: FinishReason
  model: string | null
  retryCount: number
  deletedAt: number | null
  tokensPerSecond?: number | null
  tokenCount?: number | null
  generationTimeMs?: number | null
}

export interface EndpointConfig {
  id: string
  name: string
  baseUrl: string
  apiKey: string | null
  defaultModel: string | null
  isDefault: boolean
  visionModels?: string[]
  availableModels?: string[]
}

export interface RetryFilterConfig {
  id: string
  name: string
  pattern: string
  flags: string
  maxAttempts: number
  backoffBaseMs: number
  backoffMultiplier: number
  timeoutMs: number
  isDefault: boolean
}

// Shape of MessageContentPart as it existed under version(1), before image/file
// content moved into attachmentBlobs - only used by the version(2) upgrade to
// read pre-migration rows.
type V1MessageContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string; width: number; height: number }
  | { type: "file"; name: string; mimeType: string; text: string }

export class AppDatabase extends Dexie {
  conversations!: EntityTable<Conversation, "id">
  messages!: EntityTable<Message, "id">
  endpointConfigs!: EntityTable<EndpointConfig, "id">
  retryFilterConfigs!: EntityTable<RetryFilterConfig, "id">
  attachmentBlobs!: EntityTable<AttachmentBlob, "id">

  constructor(name = "an-chat") {
    super(name)

    this.version(1).stores({
      conversations: "id, updatedAt",
      messages: "id, conversationId, parentId, [conversationId+parentId], deletedAt",
      endpointConfigs: "id, isDefault",
      retryFilterConfigs: "id, isDefault",
    })

    this.version(2)
      .stores({
        conversations: "id, updatedAt",
        messages: "id, conversationId, parentId, [conversationId+parentId], deletedAt",
        endpointConfigs: "id, isDefault",
        retryFilterConfigs: "id, isDefault",
        attachmentBlobs: "id",
      })
      .upgrade(async (tx) => {
        const messages = await tx.table("messages").toArray()
        for (const message of messages) {
          let changed = false
          const newContent = []
          for (const part of message.content as V1MessageContentPart[]) {
            if (part.type === "image" && "base64" in part) {
              const blobId = nanoid()
              await tx.table("attachmentBlobs").add({
                id: blobId,
                kind: "image",
                mimeType: part.mimeType,
                data: part.base64,
                refCount: 1,
              })
              newContent.push({ type: "image", blobId, mimeType: part.mimeType, width: part.width, height: part.height })
              changed = true
            } else if (part.type === "file" && "text" in part) {
              const blobId = nanoid()
              await tx.table("attachmentBlobs").add({
                id: blobId,
                kind: "file",
                mimeType: part.mimeType,
                data: part.text,
                refCount: 1,
              })
              newContent.push({ type: "file", blobId, name: part.name, mimeType: part.mimeType })
              changed = true
            } else {
              newContent.push(part)
            }
          }
          if (changed) {
            await tx.table("messages").update(message.id, { content: newContent })
          }
        }
      })
  }
}

export const db = new AppDatabase()

// Attachment bytes should never be written to the log store raw, regardless
// of how big they are - redact them structurally rather than relying solely
// on the log store's generic size cap to catch it after the fact.
function redactForLogging(value: unknown, redactKey: string | null): unknown {
  if (Array.isArray(value)) {
    return value.map((v) => redactForLogging(v, redactKey))
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).map(([key, v]) => {
      if (key === redactKey && typeof v === "string") {
        return [key, `[${v.length} chars, redacted]`]
      }
      return [key, redactForLogging(v, redactKey)]
    })
    return Object.fromEntries(entries)
  }
  return value
}

db.use({
  stack: "dbcore",
  create(downlevelDatabase) {
    return {
      ...downlevelDatabase,
      table(tableName) {
        const downlevelTable = downlevelDatabase.table(tableName)
        return {
          ...downlevelTable,
          mutate(req) {
            const keys: unknown[] =
              req.type === "add" || req.type === "put"
                ? req.values.map((v) => (v as { id?: unknown }).id)
                : req.type === "delete"
                  ? req.keys
                  : []
            const keySummary = keys.length > 0 ? ` [${keys.join(", ")}]` : ""
            // Log a redacted copy of the row data being written, not the raw
            // `req` - it also carries a Dexie transaction object (`req.trans`)
            // that isn't meaningful to log and may not serialize cleanly.
            const redactKey = tableName === "attachmentBlobs" ? "data" : null
            const loggedDetail =
              req.type === "add" || req.type === "put"
                ? { values: redactForLogging(req.values, redactKey) }
                : { keys }
            log("db", "info", `${tableName}.${req.type}${keySummary}`, loggedDetail)
            return downlevelTable.mutate(req)
          },
        }
      },
    }
  },
})
