# Development Thoughts & Rationale

## Fix Stop Button Response Timer Bug
- When `stop()` was triggered, the `AbortController` aborted the request, but `streamInto` broke out of the streaming loop without updating `message.status` from `"streaming"` to `"aborted"` in IndexedDB.
- Because `message.status` remained `"streaming"`, `MessageRow`'s `useTick` hook continued running indefinitely, updating the elapsed timer even though streaming had halted.
- Fix: In `streamInto` (`use-chat-stream.ts`), when `controller.signal.aborted` is true (or when an `AbortError` is caught), update the message with `status: "aborted"`, `finishReason: "aborted"`, and `generationTimeMs: elapsedMs`. This immediately stops `useTick`, sets `isStreaming` to false, and displays the static final generation time and stop reason.
