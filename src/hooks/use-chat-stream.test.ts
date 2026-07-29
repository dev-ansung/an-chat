import { describe, expect, it } from "vitest"
import { processStreamCompletion } from "@/hooks/use-chat-stream"
import type { LlmClient, StreamDelta } from "@/lib/llm/types"
import type { RetryPolicy } from "@/lib/llm/retry"

const mockRetryPolicy: RetryPolicy = {
  pattern: "",
  flags: "i",
  maxAttempts: 1,
  backoffBaseMs: 10,
  backoffMultiplier: 2,
  timeoutMs: 10000,
}

describe("processStreamCompletion", () => {
  it("dispatches onDelta and onDone handlers during normal completion stream", async () => {
    async function* mockGenerator(): AsyncGenerator<StreamDelta, void, unknown> {
      yield { type: "delta", content: "Hello" }
      yield { type: "delta", content: " world" }
      yield { type: "done", finishReason: "stop", usage: { completionTokens: 2, totalTokens: 5 } }
    }

    const mockClient: LlmClient = {
      streamChatCompletion: () => mockGenerator(),
    }

    const deltas: string[] = []
    let doneData: unknown = null

    const controller = new AbortController()

    await processStreamCompletion(
      mockClient,
      { baseUrl: "http://localhost:1234", model: "m", messages: [] },
      mockRetryPolicy,
      {
        onDelta: (text) => {
          deltas.push(text)
        },
        onDone: (data) => {
          doneData = data
        },
        onError: () => {},
        onAborted: () => {},
      },
      controller.signal,
      ""
    )

    expect(deltas).toEqual(["Hello", "Hello world"])
    expect(doneData).toMatchObject({
      text: "Hello world",
      finishReason: "stop",
      tokenCount: 2,
    })
  })

  it("dispatches onError handler on stream error", async () => {
    async function* mockErrorGenerator(): AsyncGenerator<StreamDelta, void, unknown> {
      yield { type: "error", error: "Connection lost" }
    }

    const mockClient: LlmClient = {
      streamChatCompletion: () => mockErrorGenerator(),
    }

    let errorMsg = ""
    const controller = new AbortController()

    await processStreamCompletion(
      mockClient,
      { baseUrl: "http://localhost:1234", model: "m", messages: [] },
      mockRetryPolicy,
      {
        onDelta: () => {},
        onDone: () => {},
        onError: (msg) => {
          errorMsg = msg
        },
        onAborted: () => {},
      },
      controller.signal,
      ""
    )

    expect(errorMsg).toBe("Connection lost")
  })
})
