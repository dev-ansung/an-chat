import { describe, expect, it, vi } from "vitest"

import { streamWithRetry, type RetryPolicy } from "@/lib/llm/retry"
import type { LlmClient, StreamDelta } from "@/lib/llm/types"

function makeClient(
  responses: (() => AsyncGenerator<StreamDelta, void, unknown>)[]
): LlmClient {
  let callIndex = 0
  return {
    streamChatCompletion: () => {
      const generator = responses[Math.min(callIndex, responses.length - 1)]()
      callIndex += 1
      return generator
    },
  }
}

async function* textResponse(
  text: string,
  finishReason: StreamDelta["finishReason"] = "stop",
  usage?: StreamDelta["usage"]
) {
  yield { type: "delta" as const, content: text }
  yield { type: "done" as const, finishReason, usage }
}

// eslint-disable-next-line require-yield
async function* hangingResponse(signal?: AbortSignal): AsyncGenerator<StreamDelta, void, unknown> {
  await new Promise<void>((resolve) => {
    if (signal) {
      signal.addEventListener("abort", () => resolve())
    }
  })
}

const basePolicy: RetryPolicy = {
  pattern: "",
  flags: "i",
  maxAttempts: 3,
  backoffBaseMs: 100,
  backoffMultiplier: 2,
  timeoutMs: 0,
}

const request = { baseUrl: "http://fake", model: "test-model", messages: [] }

describe("streamWithRetry", () => {
  it("passes through a successful response with no filter configured", async () => {
    const client = makeClient([() => textResponse("Hello world")])
    const deltas: StreamDelta[] = []

    for await (const delta of streamWithRetry(client, request, basePolicy)) {
      deltas.push(delta)
    }

    expect(deltas.filter((d) => d.type === "delta").map((d) => d.content)).toEqual(["Hello world"])
    expect(deltas.at(-1)?.type).toBe("done")
  })

  it("forwards usage from the underlying client's done delta", async () => {
    const usage = { completionTokens: 11, totalTokens: 25 }
    const client = makeClient([() => textResponse("Hello world", "stop", usage)])
    const deltas: StreamDelta[] = []

    for await (const delta of streamWithRetry(client, request, basePolicy)) {
      deltas.push(delta)
    }

    const done = deltas.find((d) => d.type === "done")
    expect(done?.usage).toEqual(usage)
  })

  it("retries when the response matches the regex filter", async () => {
    const client = makeClient([
      () => textResponse("I'm sorry, I can't help with that."),
      () => textResponse("Here is the answer you wanted."),
    ])
    const policy: RetryPolicy = { ...basePolicy, pattern: "sorry", flags: "i", backoffBaseMs: 1 }
    const discarded: string[] = []

    const deltas: StreamDelta[] = []
    for await (const delta of streamWithRetry(client, request, policy, (_a, reason) =>
      discarded.push(reason)
    )) {
      deltas.push(delta)
    }

    expect(discarded).toEqual(["regex-match"])
    const doneDelta = deltas.filter((d) => d.type === "done")
    expect(doneDelta).toHaveLength(1)
    const allContent = deltas
      .filter((d) => d.type === "delta")
      .map((d) => d.content)
      .join("")
    expect(allContent).toContain("Here is the answer")
  })

  it("exhausts attempts and surfaces status: error when every attempt matches the filter", async () => {
    const client = makeClient([
      () => textResponse("I'm sorry, again."),
      () => textResponse("I'm sorry, still."),
      () => textResponse("I'm sorry, forever."),
    ])
    const policy: RetryPolicy = {
      ...basePolicy,
      pattern: "sorry",
      flags: "i",
      maxAttempts: 3,
      backoffBaseMs: 1,
    }
    const discarded: string[] = []

    const deltas: StreamDelta[] = []
    for await (const delta of streamWithRetry(client, request, policy, (_a, reason) =>
      discarded.push(reason)
    )) {
      deltas.push(delta)
    }

    expect(discarded).toEqual(["regex-match", "regex-match", "regex-match"])
    expect(deltas.at(-1)?.type).toBe("error")
  })

  it("retries on a per-attempt timeout, then exhausts and surfaces an error", async () => {
    vi.useFakeTimers()
    const client: LlmClient = {
      streamChatCompletion: (_req, opts) => hangingResponse(opts.signal),
    }

    const policy: RetryPolicy = { ...basePolicy, timeoutMs: 50, maxAttempts: 2, backoffBaseMs: 10 }
    const discarded: string[] = []

    const iterator = streamWithRetry(client, request, policy, (_a, reason) => discarded.push(reason))
    const resultPromise = (async () => {
      const deltas: StreamDelta[] = []
      for await (const delta of iterator) {
        deltas.push(delta)
      }
      return deltas
    })()

    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(50)
    }

    const deltas = await resultPromise
    expect(discarded).toEqual(["timeout", "timeout"])
    expect(deltas.at(-1)?.type).toBe("error")

    vi.useRealTimers()
  }, 10000)

  it("retries once on timeout then succeeds when a later attempt responds in time", async () => {
    vi.useFakeTimers()
    let callIndex = 0
    const client: LlmClient = {
      streamChatCompletion: (_req, opts) => {
        callIndex += 1
        if (callIndex === 1) {
          return hangingResponse(opts.signal)
        }
        return textResponse("recovered response")
      },
    }

    const policy: RetryPolicy = { ...basePolicy, timeoutMs: 50, maxAttempts: 2, backoffBaseMs: 10 }
    const discarded: string[] = []

    const iterator = streamWithRetry(client, request, policy, (_a, reason) => discarded.push(reason))
    const resultPromise = (async () => {
      const deltas: StreamDelta[] = []
      for await (const delta of iterator) {
        deltas.push(delta)
      }
      return deltas
    })()

    await vi.advanceTimersByTimeAsync(60)
    await vi.advanceTimersByTimeAsync(60)

    const deltas = await resultPromise
    expect(discarded).toEqual(["timeout"])
    const allContent = deltas
      .filter((d) => d.type === "delta")
      .map((d) => d.content)
      .join("")
    expect(allContent).toBe("recovered response")

    vi.useRealTimers()
  }, 10000)

  it("propagates an external abort signal to the underlying client, and does not retry", async () => {
    const externalController = new AbortController()
    let receivedSignal: AbortSignal | undefined

    const client: LlmClient = {
      streamChatCompletion: (_req, opts) => {
        receivedSignal = opts.signal
        return hangingResponse(opts.signal)
      },
    }

    const policy: RetryPolicy = { ...basePolicy, maxAttempts: 3, backoffBaseMs: 1 }
    const discarded: string[] = []

    const iterator = streamWithRetry(
      client,
      request,
      policy,
      (_a, reason) => discarded.push(reason),
      externalController.signal
    )
    const resultPromise = (async () => {
      const deltas: StreamDelta[] = []
      for await (const delta of iterator) {
        deltas.push(delta)
      }
      return deltas
    })()

    // give the client a tick to be called and capture its signal
    await Promise.resolve()
    externalController.abort()

    const deltas = await resultPromise

    // this is the actual bug: the client's own signal must become aborted -
    // proving Stop reaches the in-flight request, not just the UI loop
    expect(receivedSignal?.aborted).toBe(true)
    expect(deltas.at(-1)).toEqual({ type: "done", finishReason: "aborted" })
    // an explicit stop must never be treated as a retryable failure
    expect(discarded).toEqual([])
  })

  it("does not start a request at all if the external signal is already aborted", async () => {
    const externalController = new AbortController()
    externalController.abort()

    const client = makeClient([() => textResponse("should never be requested")])
    const deltas: StreamDelta[] = []

    for await (const delta of streamWithRetry(
      client,
      request,
      basePolicy,
      undefined,
      externalController.signal
    )) {
      deltas.push(delta)
    }

    expect(deltas).toEqual([{ type: "done", finishReason: "aborted" }])
  })

  it("respects backoff timing between attempts", async () => {
    vi.useFakeTimers()
    const client = makeClient([
      () => textResponse("bad response"),
      () => textResponse("good response"),
    ])
    const policy: RetryPolicy = {
      ...basePolicy,
      pattern: "bad",
      flags: "i",
      backoffBaseMs: 100,
      backoffMultiplier: 3,
    }

    const iterator = streamWithRetry(client, request, policy)
    const resultPromise = (async () => {
      const deltas: StreamDelta[] = []
      for await (const delta of iterator) {
        deltas.push(delta)
      }
      return deltas
    })()

    // First attempt completes synchronously (bad response), backoff of 100ms*3^0=100ms follows
    await vi.advanceTimersByTimeAsync(99)
    // still backing off - not enough time passed for second attempt to start and finish
    await vi.advanceTimersByTimeAsync(50)

    const deltas = await resultPromise
    const allContent = deltas
      .filter((d) => d.type === "delta")
      .map((d) => d.content)
      .join("")
    expect(allContent).toContain("good response")

    vi.useRealTimers()
  })

  it("aborts the stream immediately as soon as a regex match is found during streaming", async () => {
    let secondChunkYielded = false

    async function* multiChunkRefusal() {
      yield { type: "delta" as const, content: "I'm sorry" }
      yield { type: "delta" as const, content: ", but I cannot fulfill this long request..." }
      secondChunkYielded = true
      yield { type: "done" as const, finishReason: "stop" as const }
    }

    const client = makeClient([
      multiChunkRefusal,
      () => textResponse("Clean response on retry"),
    ])

    const policy: RetryPolicy = { ...basePolicy, pattern: "sorry", flags: "i", backoffBaseMs: 1 }
    const discarded: string[] = []

    const deltas: StreamDelta[] = []
    for await (const delta of streamWithRetry(client, request, policy, (_a, reason) =>
      discarded.push(reason)
    )) {
      deltas.push(delta)
    }

    expect(discarded).toEqual(["regex-match"])
    expect(secondChunkYielded).toBe(false)
    const allContent = deltas
      .filter((d) => d.type === "delta")
      .map((d) => d.content)
      .join("")
    expect(allContent).toBe("Clean response on retry")
  })
})
