# Testing

Every feature is isolable from the network and from a real browser, so the bulk of the test suite runs fast, in-process, with no live LLM server required. Playwright fills the remaining gap — actually driving the rendered UI — and doubles as the source of the screenshots referenced from `README.md`.

## Unit and component tests: Vitest

Runner: Vitest, chosen for native Vite integration with no separate config duplication. Component tests use `@testing-library/react`. Two libraries make the rest possible without a real browser or server:

- **`fake-indexeddb`**, imported once in `vitest.setup.ts` (`import "fake-indexeddb/auto"`), gives every test file a real in-memory IndexedDB — this is what makes the Dexie tree operations (`docs/data-model.md`) testable at all.
- **`msw`** (Mock Service Worker) intercepts `fetch` calls to a fake endpoint base URL, including simulated SSE streaming chunks, timeouts, and refusal-shaped responses — this is what makes the LLM client, retry, and continuation logic testable without a real LM Studio/Ollama instance.

Test files live alongside the source they test (`foo.ts` → `foo.test.ts`, `foo.tsx` → `foo.test.tsx`), not in a separate `__tests__` tree. Roughly, by area:

| Area | What's covered | Where |
|---|---|---|
| LLM client | request shape (headers, body, `stream_options`, `reasoning_effort`), SSE chunk parsing in order, `[DONE]` handling, usage-chunk parsing, multimodal request shape | `src/lib/llm/openai-compatible-client.test.ts` |
| Retry/refusal filter | phrase match triggers mid-stream abort + retry, timeout retry, exhaustion after `maxAttempts`, backoff timing (via Vitest fake timers) | `src/lib/llm/retry.test.ts` |
| Continuation | available regardless of `finishReason`; response concatenates onto the same message, not a new node; system prompt is prepended when set | `src/lib/llm/continuation.test.ts` |
| Image compression | dimension/quality respected, non-image files rejected, PNG preserved for transparency | `src/lib/image/compress.test.ts` |
| Message tree operations | append/edit/regenerate/delete/restore/branch-switching against `fake-indexeddb`, per `docs/data-model.md`'s core-operations table | `src/lib/db/messages.test.ts` |
| Conversation operations | duplicate, hard delete, fork-from-message | `src/lib/db/conversations.test.ts` |
| DB logging middleware | base64 content is redacted before being logged, never stored raw regardless of size | `src/lib/db/schema.test.ts` |
| Log store | count and size caps, redaction | `src/store/log-store.test.ts` |
| Chat orchestration hook | send/regenerate/continue wiring | `src/hooks/use-chat-stream.test.ts` |
| Component smoke tests | composer send/attach/model-picker behavior, branch-switcher rendering and clicks, sidebar rename/duplicate/delete, settings forms persisting and marking defaults, message-row action buttons | one `*.test.tsx` per component, alongside the component |

Run with `npm run test` (or `npm run test:watch` while iterating).

## End-to-end: Playwright

Vitest and `msw` cover logic in isolation, but nothing above drives the actual rendered UI in a real browser. A small Playwright suite (`e2e/`, kept separate from `src/**/*.test.ts` so Vitest doesn't try to pick it up) fills that gap.

Structure:

```
e2e/
  fixtures.ts              # seeds Dexie (via page.evaluate against the app's own db module) with
                            # deterministic conversations/messages/branches for repeatable runs -
                            # no live LLM endpoint dependency, everything is pre-seeded data
  fixtures/                # small, self-contained demo images checked into the repo for the
                            # multi-image spec (not a dependency on any user-facing demo asset)
  screenshots.spec.ts       # the three specs below
playwright.config.ts        # baseURL -> `vite preview` (a production build, not `vite dev`), so
                             # screenshots reflect what actually ships
```

Each spec is a real assertion first, and only takes its screenshot after the assertion passes — a broken UI state can't silently ship a stale-looking screenshot:

- **Hero shot**: loads a seeded multi-message, multi-branch conversation; asserts the thread renders; screenshots to `docs/images/screenshot.png` (referenced from `README.md`'s header).
- **Branch navigation**: seeds a message with sibling branches; asserts the branch-switcher's "n/m" counter and that clicking through it changes the visible message text; screenshots to `docs/images/branching.png`.
- **Multi-image compression preview**: seeds two pending attachments; opens the File Preview dialog for one; asserts the compressed-size readout is populated and updates when the quality slider moves (i.e. a real compression pass ran, not a placeholder); screenshots to `docs/images/compression-preview.png`.

Run with `npm run test:e2e`. Screenshots are committed to `docs/images/` and only regenerated manually when the UI changes enough to matter — they're not re-run on every CI push, to avoid noisy diffs from anti-aliasing/font-rendering differences across machines. This suite is not wired into the required CI gate (Playwright + browser install is heavier than the Vitest suite); run it locally, or as an optional non-blocking CI job.

## The gate

`npm run typecheck && npm run lint && npm run test && npm run build` — all four must pass before a change is considered done. `npm run build`'s `tsc -b` project-reference build has, at least once, caught a type error that plain `npm run typecheck` (a bare `tsc --noEmit`) missed — don't treat a clean `typecheck` alone as sufficient; always confirm `build` too. See `docs/contributing.md` for the rest of the day-to-day workflow this gate fits into.
