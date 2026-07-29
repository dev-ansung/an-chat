import Dexie, { type EntityTable } from "dexie"

import { log } from "@/lib/logger"

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  activeLeafId: string | null
  endpointConfigId: string | null
  retryFilterId: string | null
  modelOverride?: string | null
  systemPrompt?: string | null
}

export type MessageContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string; width: number; height: number }
  | { type: "file"; name: string; mimeType: string; text: string }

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

export class AppDatabase extends Dexie {
  conversations!: EntityTable<Conversation, "id">
  messages!: EntityTable<Message, "id">
  endpointConfigs!: EntityTable<EndpointConfig, "id">
  retryFilterConfigs!: EntityTable<RetryFilterConfig, "id">

  constructor() {
    super("an-chat")

    this.version(1).stores({
      conversations: "id, updatedAt",
      messages: "id, conversationId, parentId, [conversationId+parentId], deletedAt",
      endpointConfigs: "id, isDefault",
      retryFilterConfigs: "id, isDefault",
    })
  }
}

export const db = new AppDatabase()

// Base64 image/file content should never be written to the log store raw,
// regardless of how big it is - redact it structurally rather than relying
// solely on the log store's generic size cap to catch it after the fact.
function redactForLogging(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactForLogging)
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).map(([key, v]) => {
      if (key === "base64" && typeof v === "string") {
        return [key, `[${v.length} chars, redacted]`]
      }
      return [key, redactForLogging(v)]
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
            const loggedDetail =
              req.type === "add" || req.type === "put" ? { values: redactForLogging(req.values) } : { keys }
            log("db", "info", `${tableName}.${req.type}${keySummary}`, loggedDetail)
            return downlevelTable.mutate(req)
          },
        }
      },
    }
  },
})
