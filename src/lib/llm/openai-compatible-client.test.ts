import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { http, HttpResponse } from "msw"
import { setupServer } from "msw/node"

import { OpenAiCompatibleClient, fetchModels, resolveModels } from "@/lib/llm/openai-compatible-client"
import type { ChatCompletionRequest } from "@/lib/llm/types"
import { useLogStore } from "@/store/log-store"

const BASE_URL = "http://fake-server.test/v1"

function sseChunk(payload: object) {
  return `data: ${JSON.stringify(payload)}\n\n`
}

const server = setupServer()

beforeAll(() => server.listen({ onUnhandledRequest: "error" }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe("OpenAiCompatibleClient", () => {
  it("builds the request with the correct URL, headers, and body", async () => {
    let capturedRequest: Request | null = null
    let capturedBody: unknown = null

    server.use(
      http.post(`${BASE_URL}/chat/completions`, async ({ request }) => {
        capturedRequest = request
        capturedBody = await request.json()
        return new HttpResponse(
          sseChunk({ choices: [{ delta: { content: "hi" } }] }) + "data: [DONE]\n\n",
          { headers: { "Content-Type": "text/event-stream" } }
        )
      })
    )

    const client = new OpenAiCompatibleClient()
    const request: ChatCompletionRequest = {
      baseUrl: BASE_URL,
      apiKey: "secret-key",
      model: "test-model",
      messages: [{ role: "user", content: "Hello" }],
    }

    const controller = new AbortController()
    const deltas = []
    for await (const delta of client.streamChatCompletion(request, { signal: controller.signal })) {
      deltas.push(delta)
    }

    expect(capturedRequest).not.toBeNull()
    expect(capturedRequest!.headers.get("Authorization")).toBe("Bearer secret-key")
    expect(capturedBody).toMatchObject({
      model: "test-model",
      messages: [{ role: "user", content: "Hello" }],
      stream: true,
      reasoning_effort: "none",
    })
    expect(deltas.some((d) => d.type === "delta" && d.content === "hi")).toBe(true)
    expect(deltas.some((d) => d.type === "done")).toBe(true)
  })

  it("never logs raw image data URIs when a request includes an image", async () => {
    useLogStore.setState({ entries: [] })
    server.use(
      http.post(`${BASE_URL}/chat/completions`, () => {
        return new HttpResponse("data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } })
      })
    )

    const client = new OpenAiCompatibleClient()
    const hugeBase64 = "a".repeat(50_000)
    const request: ChatCompletionRequest = {
      baseUrl: BASE_URL,
      model: "test-model",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "what is this" },
            { type: "image_url", image_url: { url: `data:image/png;base64,${hugeBase64}` } },
          ],
        },
      ],
    }

    const controller = new AbortController()
    for await (const _ of client.streamChatCompletion(request, { signal: controller.signal })) {
      // drain
    }

    const logged = JSON.stringify(useLogStore.getState().entries)
    expect(logged).not.toContain(hugeBase64)
    expect(logged.length).toBeLessThan(hugeBase64.length)
  })

  it("parses multiple SSE chunks in order and stops on [DONE]", async () => {
    server.use(
      http.post(`${BASE_URL}/chat/completions`, () => {
        const body =
          sseChunk({ choices: [{ delta: { content: "Hello" } }] }) +
          sseChunk({ choices: [{ delta: { content: " world" } }] }) +
          "data: [DONE]\n\n"
        return new HttpResponse(body, { headers: { "Content-Type": "text/event-stream" } })
      })
    )

    const client = new OpenAiCompatibleClient()
    const controller = new AbortController()
    const deltas = []
    for await (const delta of client.streamChatCompletion(
      { baseUrl: BASE_URL, model: "m", messages: [] },
      { signal: controller.signal }
    )) {
      deltas.push(delta)
    }

    const contentDeltas = deltas.filter((d) => d.type === "delta").map((d) => d.content)
    expect(contentDeltas).toEqual(["Hello", " world"])
    expect(deltas.at(-1)?.type).toBe("done")
  })

  it("yields finishReason from the final chunk", async () => {
    server.use(
      http.post(`${BASE_URL}/chat/completions`, () => {
        const body = sseChunk({
          choices: [{ delta: {}, finish_reason: "stop" }],
        })
        return new HttpResponse(body, { headers: { "Content-Type": "text/event-stream" } })
      })
    )

    const client = new OpenAiCompatibleClient()
    const controller = new AbortController()
    const deltas = []
    for await (const delta of client.streamChatCompletion(
      { baseUrl: BASE_URL, model: "m", messages: [] },
      { signal: controller.signal }
    )) {
      deltas.push(delta)
    }

    const done = deltas.find((d) => d.type === "done")
    expect(done?.finishReason).toBe("stop")
  })

  it("requests stream_options.include_usage so servers send a usage chunk", async () => {
    let capturedBody: unknown = null
    server.use(
      http.post(`${BASE_URL}/chat/completions`, async ({ request }) => {
        capturedBody = await request.json()
        return new HttpResponse(sseChunk({ choices: [{ delta: { content: "hi" } }] }) + "data: [DONE]\n\n", {
          headers: { "Content-Type": "text/event-stream" },
        })
      })
    )

    const client = new OpenAiCompatibleClient()
    const controller = new AbortController()
    for await (const _ of client.streamChatCompletion(
      { baseUrl: BASE_URL, model: "m", messages: [] },
      { signal: controller.signal }
    )) {
      // drain
    }

    expect(capturedBody).toMatchObject({ stream_options: { include_usage: true } })
  })

  it("captures usage from a trailing chunk sent after finish_reason", async () => {
    server.use(
      http.post(`${BASE_URL}/chat/completions`, () => {
        const body =
          sseChunk({ choices: [{ delta: { content: "hi" } }] }) +
          sseChunk({ choices: [{ delta: {}, finish_reason: "stop" }] }) +
          sseChunk({
            choices: [],
            usage: { prompt_tokens: 14, completion_tokens: 11, total_tokens: 25 },
          }) +
          "data: [DONE]\n\n"
        return new HttpResponse(body, { headers: { "Content-Type": "text/event-stream" } })
      })
    )

    const client = new OpenAiCompatibleClient()
    const controller = new AbortController()
    const deltas = []
    for await (const delta of client.streamChatCompletion(
      { baseUrl: BASE_URL, model: "m", messages: [] },
      { signal: controller.signal }
    )) {
      deltas.push(delta)
    }

    const done = deltas.find((d) => d.type === "done")
    expect(done?.finishReason).toBe("stop")
    expect(done?.usage).toEqual({ completionTokens: 11, totalTokens: 25 })
    // exactly one "done" - the usage chunk shouldn't produce a second one
    expect(deltas.filter((d) => d.type === "done")).toHaveLength(1)
  })

  it("yields an error delta on a non-ok response", async () => {
    server.use(
      http.post(`${BASE_URL}/chat/completions`, () => {
        return new HttpResponse("server error", { status: 500 })
      })
    )

    const client = new OpenAiCompatibleClient()
    const controller = new AbortController()
    const deltas = []
    for await (const delta of client.streamChatCompletion(
      { baseUrl: BASE_URL, model: "m", messages: [] },
      { signal: controller.signal }
    )) {
      deltas.push(delta)
    }

    expect(deltas).toHaveLength(1)
    expect(deltas[0].type).toBe("error")
  })

  it("omits Authorization header when no API key is provided", async () => {
    let capturedRequest: Request | null = null

    server.use(
      http.post(`${BASE_URL}/chat/completions`, async ({ request }) => {
        capturedRequest = request
        return new HttpResponse("data: [DONE]\n\n", {
          headers: { "Content-Type": "text/event-stream" },
        })
      })
    )

    const client = new OpenAiCompatibleClient()
    const controller = new AbortController()
    for await (const _ of client.streamChatCompletion(
      { baseUrl: BASE_URL, model: "m", messages: [] },
      { signal: controller.signal }
    )) {
      // drain
    }

    expect(capturedRequest!.headers.get("Authorization")).toBeNull()
  })

  it("sends multimodal content as image_url parts", async () => {
    let capturedBody: unknown = null

    server.use(
      http.post(`${BASE_URL}/chat/completions`, async ({ request }) => {
        capturedBody = await request.json()
        return new HttpResponse("data: [DONE]\n\n", {
          headers: { "Content-Type": "text/event-stream" },
        })
      })
    )

    const client = new OpenAiCompatibleClient()
    const controller = new AbortController()
    const request: ChatCompletionRequest = {
      baseUrl: BASE_URL,
      model: "vision-model",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "What is this?" },
            { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
          ],
        },
      ],
    }

    for await (const _ of client.streamChatCompletion(request, { signal: controller.signal })) {
      // drain
    }

    expect(capturedBody).toMatchObject({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "What is this?" },
            { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
          ],
        },
      ],
    })
  })
})

describe("fetchModels", () => {
  it("returns model ids from the /models endpoint", async () => {
    server.use(
      http.get(`${BASE_URL}/models`, () => {
        return HttpResponse.json({ data: [{ id: "model-a" }, { id: "model-b" }] })
      })
    )

    const models = await fetchModels(BASE_URL)
    expect(models).toEqual([{ id: "model-a" }, { id: "model-b" }])
  })

  it("throws when the endpoint responds with an error status", async () => {
    server.use(
      http.get(`${BASE_URL}/models`, () => {
        return new HttpResponse(null, { status: 404 })
      })
    )

    await expect(fetchModels(BASE_URL)).rejects.toThrow()
  })

  it("falls back to /v1/models when a bare host with no /v1 returns 404", async () => {
    const bareHost = "http://fake-server.test"
    server.use(
      http.get(`${bareHost}/models`, () => {
        return new HttpResponse(null, { status: 404 })
      }),
      http.get(`${bareHost}/v1/models`, () => {
        return HttpResponse.json({ data: [{ id: "model-a" }] })
      })
    )

    const models = await fetchModels(bareHost)
    expect(models).toEqual([{ id: "model-a" }])
  })

  it("falls back to /v1/models when a bare host returns 200 with an error body (LM Studio)", async () => {
    const bareHost = "http://fake-server.test"
    server.use(
      http.get(`${bareHost}/models`, () => {
        return HttpResponse.json({ error: "Unexpected endpoint or method. (GET /models)" })
      }),
      http.get(`${bareHost}/v1/models`, () => {
        return HttpResponse.json({ data: [{ id: "model-a" }] })
      })
    )

    const models = await fetchModels(bareHost)
    expect(models).toEqual([{ id: "model-a" }])
  })
})

describe("resolveModels", () => {
  it("reports back the /v1-corrected base URL when the bare host needed the fallback", async () => {
    const bareHost = "http://fake-server.test"
    server.use(
      http.get(`${bareHost}/models`, () => {
        return new HttpResponse(null, { status: 404 })
      }),
      http.get(`${bareHost}/v1/models`, () => {
        return HttpResponse.json({ data: [{ id: "model-a" }] })
      })
    )

    const result = await resolveModels(bareHost)
    expect(result.baseUrl).toBe("http://fake-server.test/v1")
    expect(result.models).toEqual([{ id: "model-a" }])
  })

  it("keeps the original base URL when it already worked", async () => {
    server.use(
      http.get(`${BASE_URL}/models`, () => {
        return HttpResponse.json({ data: [{ id: "model-a" }] })
      })
    )

    const result = await resolveModels(BASE_URL)
    expect(result.baseUrl).toBe(BASE_URL)
  })
})
