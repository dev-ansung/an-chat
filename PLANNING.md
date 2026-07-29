# Planning notes: Stop button fix + logging

Follow-up work identified while diagnosing "the stop button doesn't really send a stop signal to the LLM server" (2026-07-28/29). Verified with two throwaway HTML prototypes tested against a live LM Studio instance (`http://localhost:1234`), opened as local `file://` pages to avoid the mixed-content block a hosted artifact hits when calling `http://localhost` from `https://`.

## What was tested

1. **`/api/v1/chat`** (the README's stale, non-streaming custom endpoint - not what the app actually uses): confirmed via `curl -v` that it's non-streaming, buffers the entire reply server-side, returns one JSON blob. `AbortController.abort()` correctly threw `AbortError` client-side, but there was never any partial text to preserve - the server hadn't sent anything yet when the fetch was cancelled. Not directly relevant to the app's bug, but useful negative-control data point.
2. **`/v1/chat/completions`** with `stream: true` (the real OpenAI-compatible SSE endpoint `openai-compatible-client.ts` actually calls): confirmed a hand-rolled fetch + `ReadableStream` reader + `AbortController` correctly stops mid-stream, preserves whatever partial text had already arrived, and the event log showed exact delta-by-delta timestamps. This is the reference behavior the app should match.

## Finding 1: the app's Stop button doesn't abort anything

Root cause, confirmed by reading `src/hooks/use-chat-stream.ts` and `src/lib/llm/retry.ts` side by side:

- `use-chat-stream.ts`'s `streamInto` creates its own `AbortController` (`controller`, line ~79), stores it in `abortRef` so the composer's Stop button can call `.abort()` on it via `stop()`.
- That `controller.signal` is **never passed into `streamWithRetry(...)`**. The call site only passes `client`, `request`, `policy`, and the `onAttemptDiscarded` callback - no `{ signal }`.
- Instead, `retry.ts` creates its own **separate, internal** `AbortController` per attempt (line ~39), whose signal is what actually gets passed to `client.streamChatCompletion(request, { signal: controller.signal })` (retry.ts's own `controller`, unrelated to the hook's). That internal controller is only ever aborted by `retry.ts`'s own per-attempt timeout (line ~47) - nothing external can reach it.
- The only place the hook's `controller.signal.aborted` is even read is line ~104 (`if (controller.signal.aborted) break`), inside the `for await` loop over `streamWithRetry`'s output - which only takes effect *after* `streamWithRetry` yields its next value. The underlying `fetch`/`ReadableStream` reader inside `retry.ts`/`openai-compatible-client.ts` keeps running regardless; clicking Stop just makes the UI stop *rendering* further deltas, it doesn't cancel the network request or tell the server to stop generating.

**Fix**: `streamWithRetry` needs to accept an external `AbortSignal` (or the caller's `AbortController` itself) and either (a) pass it straight through to `client.streamChatCompletion` instead of only using its own internal per-attempt controller, or (b) wire the external signal to also abort the internal per-attempt controller (e.g. `externalSignal.addEventListener("abort", () => controller.abort())` at the top of each attempt's loop iteration, alongside the existing timeout-triggered abort). Option (b) is probably cleaner since it keeps the per-attempt-timeout behavior intact while composing with an external stop. `use-chat-stream.ts` then passes its `controller.signal` through to `streamWithRetry`.

Once fixed, verify against the same SSE prototype pattern: send a long generation, click Stop mid-stream, confirm (1) the network request actually terminates (check dev tools Network tab - the request should show as cancelled, not complete in the background), and (2) the partial text already streamed stays in the message rather than being discarded, matching what the working prototype demonstrated.

## Finding 2: the app needs better logging for this class of bug

This bug was invisible from the UI - Stop *looked* like it worked (streaming visibly stopped, `isStreaming` flipped back to false), but nothing showed that the underlying request was still alive. The prototypes made the bug obvious specifically because they logged the actual fetch/abort lifecycle (open, headers received, each delta, abort called, abort caught) with real timestamps - the app has none of this today.

Concretely worth adding:
- A dev-facing (not necessarily user-facing) log of the request lifecycle per generation: request start, each SSE delta received (or at least a count/throughput), abort requested, abort confirmed vs. request actually still in flight, stream end reason (`done`/`aborted`/`error`).
- Specifically for Stop: log whether the `fetch`'s underlying connection was actually cancelled (verifiable in dev tools regardless, but worth a console log line for quick sanity checks without opening the Network tab every time).
- Consider whether this belongs behind a debug flag/setting rather than always-on console noise, given the app is meant to be usable by non-technical users too - a simple `localStorage`-gated verbose-logging toggle would fit the app's existing "settings persisted in Dexie, small local-first tool" character without adding new UI surface for something diagnostic.

Not scoped further yet - revisit once Finding 1's fix is in and we can confirm what signal is actually most useful to log.
