import Dexie, { type EntityTable } from "dexie"

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  activeLeafId: string | null
  endpointConfigId: string | null
  retryFilterId: string | null
}

export type MessageContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string; width: number; height: number }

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
