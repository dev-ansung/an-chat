import type { ChatCompletionRequest, LlmClient, StreamDelta } from "@/lib/llm/types"
import { log } from "@/lib/logger"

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
  onAttemptDiscarded?: (attempt: number, reason: DiscardReason) => void,
  externalSignal?: AbortSignal
): AsyncGenerator<StreamDelta, void, unknown> {
  const regex = buildRegex(policy)
  const maxAttempts = Math.max(1, policy.maxAttempts)

  if (externalSignal?.aborted) {
    yield { type: "done", finishReason: "aborted" }
    return
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // Each attempt gets its own controller so a per-attempt timeout can abort
    // just that attempt without tearing down retry state - but it also needs
    // to abort the moment the caller's own signal (e.g. the user's Stop
    // button) fires, otherwise external cancellation never reaches the
    // in-flight fetch/stream underneath.
    const controller = new AbortController()
    const onExternalAbort = () => controller.abort()
    externalSignal?.addEventListener("abort", onExternalAbort)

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
    let usage: StreamDelta["usage"]
    let sawError = false
    let errorMessage: string | undefined
    let matchedRegex = false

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
          if (regex && regex.test(buffer)) {
            matchedRegex = true
            controller.abort()
            break
          }
          yield delta
        } else if (delta.type === "done") {
          finishReason = delta.finishReason ?? null
          usage = delta.usage
        } else if (delta.type === "error") {
          sawError = true
          errorMessage = delta.error
        }
      }
    } catch (err) {
      if (!matchedRegex) {
        sawError = true
        errorMessage = err instanceof Error ? err.message : String(err)
      }
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle)
      }
      externalSignal?.removeEventListener("abort", onExternalAbort)
    }

    // An external abort (user clicked Stop) ends generation outright - it
    // must never be treated as a retryable failure, unlike a timeout or a
    // regex-filter match.
    if (externalSignal?.aborted) {
      yield { type: "done", finishReason: "aborted" }
      return
    }

    if (timedOut) {
      log("retry", "warn", `attempt ${attempt + 1}/${maxAttempts} discarded (reason: timeout)`, {
        attempt,
        maxAttempts,
        reason: "timeout",
      })
      onAttemptDiscarded?.(attempt, "timeout")
      if (attempt < maxAttempts - 1) {
        await sleep(policy.backoffBaseMs * Math.pow(policy.backoffMultiplier, attempt))
        continue
      }
      yield { type: "error", error: "Request timed out after all retry attempts" }
      return
    }

    if (sawError) {
      log("retry", "warn", `attempt ${attempt + 1}/${maxAttempts} discarded (reason: error)`, {
        attempt,
        maxAttempts,
        reason: "error",
        errorMessage,
      })
      onAttemptDiscarded?.(attempt, "error")
      if (attempt < maxAttempts - 1) {
        await sleep(policy.backoffBaseMs * Math.pow(policy.backoffMultiplier, attempt))
        continue
      }
      yield { type: "error", error: errorMessage ?? "Request failed" }
      return
    }

    if (matchedRegex || (regex && regex.test(buffer))) {
      log("retry", "warn", `attempt ${attempt + 1}/${maxAttempts} discarded (reason: regex-match)`, {
        attempt,
        maxAttempts,
        reason: "regex-match",
        pattern: policy.pattern,
      })
      onAttemptDiscarded?.(attempt, "regex-match")
      if (attempt < maxAttempts - 1) {
        await sleep(policy.backoffBaseMs * Math.pow(policy.backoffMultiplier, attempt))
        continue
      }
      yield { type: "error", error: "Response matched the configured retry filter after all attempts" }
      return
    }

    yield { type: "done", finishReason, usage }
    return
  }
}
