import type { ChatCompletionRequest, LlmClient, StreamDelta } from "@/lib/llm/types"

export interface RetryPolicy {
  pattern: string
  flags: string
  maxAttempts: number
  backoffBaseMs: number
  backoffMultiplier: number
  timeoutMs: number
}

export type DiscardReason = "timeout" | "regex-match" | "error"

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function buildRegex(policy: RetryPolicy): RegExp | null {
  if (!policy.pattern) {
    return null
  }
  try {
    return new RegExp(policy.pattern, policy.flags)
  } catch {
    return null
  }
}

export async function* streamWithRetry(
  client: LlmClient,
  request: ChatCompletionRequest,
  policy: RetryPolicy,
  onAttemptDiscarded?: (attempt: number, reason: DiscardReason) => void
): AsyncGenerator<StreamDelta, void, unknown> {
  const regex = buildRegex(policy)
  const maxAttempts = Math.max(1, policy.maxAttempts)

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController()
    let timedOut = false
    let sawAnyChunk = false

    const timeoutHandle: ReturnType<typeof setTimeout> | null =
      policy.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            controller.abort()
          }, policy.timeoutMs)
        : null

    let buffer = ""
    let finishReason: StreamDelta["finishReason"] = null
    let sawError = false
    let errorMessage: string | undefined

    try {
      for await (const delta of client.streamChatCompletion(request, { signal: controller.signal })) {
        if (!sawAnyChunk) {
          sawAnyChunk = true
          if (timeoutHandle) {
            clearTimeout(timeoutHandle)
          }
        }

        if (delta.type === "delta") {
          buffer += delta.content ?? ""
          yield delta
        } else if (delta.type === "done") {
          finishReason = delta.finishReason ?? null
        } else if (delta.type === "error") {
          sawError = true
          errorMessage = delta.error
        }
      }
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle)
      }
    }

    if (timedOut) {
      onAttemptDiscarded?.(attempt, "timeout")
      if (attempt < maxAttempts - 1) {
        await sleep(policy.backoffBaseMs * Math.pow(policy.backoffMultiplier, attempt))
        continue
      }
      yield { type: "error", error: "Request timed out after all retry attempts" }
      return
    }

    if (sawError) {
      onAttemptDiscarded?.(attempt, "error")
      if (attempt < maxAttempts - 1) {
        await sleep(policy.backoffBaseMs * Math.pow(policy.backoffMultiplier, attempt))
        continue
      }
      yield { type: "error", error: errorMessage ?? "Request failed" }
      return
    }

    if (regex && regex.test(buffer)) {
      onAttemptDiscarded?.(attempt, "regex-match")
      if (attempt < maxAttempts - 1) {
        await sleep(policy.backoffBaseMs * Math.pow(policy.backoffMultiplier, attempt))
        continue
      }
      yield { type: "error", error: "Response matched the configured retry filter after all attempts" }
      return
    }

    yield { type: "done", finishReason }
    return
  }
}
