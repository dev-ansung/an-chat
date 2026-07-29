export type ChatMessageRole = "system" | "user" | "assistant"

export type ChatMessageContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }

export interface ChatCompletionMessage {
  role: ChatMessageRole
  content: string | ChatMessageContentPart[]
}

export interface ChatCompletionRequest {
  baseUrl: string
  apiKey?: string | null
  model: string
  messages: ChatCompletionMessage[]
  temperature?: number
  maxTokens?: number
  reasoningEffort?: string
  stream?: boolean
}

export type StopReason = "stop" | "length" | "content_filter" | "aborted" | null

export interface StreamUsage {
  completionTokens: number
  totalTokens: number
}

export interface StreamDelta {
  type: "delta" | "done" | "error"
  content?: string
  finishReason?: StopReason
  error?: string
  usage?: StreamUsage
}

export interface LlmClient {
  streamChatCompletion(
    request: ChatCompletionRequest,
    opts: { signal: AbortSignal }
  ): AsyncGenerator<StreamDelta, void, unknown>
}

export interface ModelInfo {
  id: string
}
