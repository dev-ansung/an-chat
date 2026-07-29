import type {
  ChatCompletionRequest,
  LlmClient,
  ModelInfo,
  StopReason,
  StreamDelta,
} from "@/lib/llm/types"

function buildUrl(baseUrl: string, path: string) {
  return `${baseUrl.replace(/\/+$/, "")}${path}`
}

function buildHeaders(apiKey?: string | null) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  }
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`
  }
  return headers
}

function normalizeFinishReason(reason: unknown): StopReason {
  if (reason === "stop" || reason === "length" || reason === "content_filter") {
    return reason
  }
  return null
}

async function* parseSseStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal
): AsyncGenerator<StreamDelta, void, unknown> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""

  try {
    while (true) {
      if (signal.aborted) {
        throw new DOMException("Aborted", "AbortError")
      }

      const { done, value } = await reader.read()
      if (done) {
        break
      }

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line.startsWith("data:")) {
          continue
        }

        const data = line.slice("data:".length).trim()
        if (data === "[DONE]") {
          yield { type: "done" }
          return
        }

        try {
          const parsed = JSON.parse(data)
          const choice = parsed.choices?.[0]
          const content: string | undefined = choice?.delta?.content
          const finishReason = normalizeFinishReason(choice?.finish_reason)

          if (content) {
            yield { type: "delta", content }
          }

          if (finishReason) {
            yield { type: "done", finishReason }
            return
          }
        } catch {
          continue
        }
      }
    }
  } finally {
    reader.releaseLock()
  }
}

export class OpenAiCompatibleClient implements LlmClient {
  async *streamChatCompletion(
    request: ChatCompletionRequest,
    opts: { signal: AbortSignal }
  ): AsyncGenerator<StreamDelta, void, unknown> {
    let response: Response
    try {
      response = await fetch(buildUrl(request.baseUrl, "/chat/completions"), {
        method: "POST",
        headers: buildHeaders(request.apiKey),
        signal: opts.signal,
        body: JSON.stringify({
          model: request.model,
          messages: request.messages,
          stream: request.stream ?? true,
          ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
          ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
        }),
      })
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        yield { type: "done", finishReason: "aborted" }
        return
      }
      yield {
        type: "error",
        error: err instanceof Error ? err.message : "Network request failed",
      }
      return
    }

    if (!response.ok || !response.body) {
      const text = await response.text().catch(() => "")
      yield {
        type: "error",
        error: `Request failed (${response.status}): ${text || response.statusText}`,
      }
      return
    }

    try {
      yield* parseSseStream(response.body, opts.signal)
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        yield { type: "done", finishReason: "aborted" }
        return
      }
      yield {
        type: "error",
        error: err instanceof Error ? err.message : "Stream read failed",
      }
    }
  }
}

async function fetchModelsAt(url: string, apiKey?: string | null): Promise<ModelInfo[]> {
  const response = await fetch(url, { headers: buildHeaders(apiKey) })
  if (!response.ok) {
    throw new Error(`Failed to fetch models (${response.status})`)
  }
  const json = await response.json()
  // Some servers (e.g. LM Studio hit at a bare host with no /v1) respond 200
  // with an `{ "error": "..." }` body for an unrecognized path rather than a
  // 4xx status - treat a missing/non-array `data` field as a failure too, so
  // the /v1 fallback below actually kicks in instead of silently returning [].
  if (!Array.isArray(json?.data)) {
    throw new Error(
      typeof json?.error === "string" ? json.error : "Response did not contain a models list"
    )
  }
  const data = json.data
  return data
    .map((item: unknown) => {
      if (item && typeof item === "object" && "id" in item) {
        return { id: String((item as { id: unknown }).id) }
      }
      return null
    })
    .filter((item: ModelInfo | null): item is ModelInfo => item !== null)
}

// LM Studio, Ollama, etc. serve their OpenAI-compatible API under /v1, but
// users often paste a bare host (e.g. "http://localhost:1234") without it -
// retry there before giving up, and report back the base URL that actually
// worked so callers can persist the corrected value.
export async function resolveModels(
  baseUrl: string,
  apiKey?: string | null
): Promise<{ baseUrl: string; models: ModelInfo[] }> {
  const trimmed = baseUrl.replace(/\/+$/, "")
  try {
    const models = await fetchModelsAt(`${trimmed}/models`, apiKey)
    return { baseUrl: trimmed, models }
  } catch (err) {
    if (!/\/v1$/.test(trimmed)) {
      try {
        const models = await fetchModelsAt(`${trimmed}/v1/models`, apiKey)
        return { baseUrl: `${trimmed}/v1`, models }
      } catch {
        // fall through to the original error below
      }
    }
    throw err
  }
}

export async function fetchModels(baseUrl: string, apiKey?: string | null): Promise<ModelInfo[]> {
  const { models } = await resolveModels(baseUrl, apiKey)
  return models
}

export const openAiCompatibleClient = new OpenAiCompatibleClient()
