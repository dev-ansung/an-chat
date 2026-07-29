# Development Thoughts & Rationale

## Fix Stop Button Response Timer Bug
- When `stop()` was triggered, the `AbortController` aborted the request, but `streamInto` broke out of the streaming loop without updating `message.status` from `"streaming"` to `"aborted"` in IndexedDB.
- Because `message.status` remained `"streaming"`, `MessageRow`'s `useTick` hook continued running indefinitely, updating the elapsed timer even though streaming had halted.
- Fix: In `streamInto` (`use-chat-stream.ts`), when `controller.signal.aborted` is true (or when an `AbortError` is caught), update the message with `status: "aborted"`, `finishReason: "aborted"`, and `generationTimeMs: elapsedMs`. This immediately stops `useTick`, sets `isStreaming` to false, and displays the static final generation time and stop reason.

## Retry & Filters Settings UI Improvements
- Clarified tab purpose with an explanatory banner at the top describing automatic refusal detection and retry logic.
- Fixed confusing empty-pattern state where an empty regex displayed "No match" against sample text with a grey placeholder; updated to explicitly show "No pattern set" when pattern is empty.
- Redesigned match feedback badges to clearly state the action taken (e.g. "Response matched - Will discard & retry" vs "Clean response - No match, response will be accepted").
- Grouped fields logically (Refusal Filter vs Timing & Backoff) with concise descriptive helper copy for every field and a quick preset button for common refusal phrases.

## Immediate Stream Abort on Refusal Match
- Updated `streamWithRetry` in `src/lib/llm/retry.ts` to test the accumulated buffer against the refusal regex as each chunk arrives during streaming, rather than waiting for the entire stream to finish.
- As soon as a match is detected (`regex.test(buffer)`), `controller.abort()` is called immediately to stop the in-flight LLM completion request and trigger the retry backoff sequence without wasting bandwidth or time streaming remaining tokens.

## Regex Flags Toggle UI
- Replaced the confusing free-text `Flags` input field (`i`, `m`, `s`) with explicit, interactive toggle buttons for Case-insensitive (`i`), Multiline (`m`), and Dot-matches-newline (`s`).
- Each toggle includes a clear description of what the flag controls and visual check indicators.
