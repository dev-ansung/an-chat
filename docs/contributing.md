# Contributing

Conventions this project already follows in practice, written down once so they don't need to be re-derived from `git log` every session.

## The gate

Before considering any change done:

```bash
npm run typecheck && npm run lint && npm run test && npm run build
```

All four, every time — not just the ones that seem relevant to the change. `npm run build` runs `tsc -b` (a project-reference build), which is stricter in some cases than `npm run typecheck`'s bare `tsc --noEmit` and has caught real type errors the latter missed. Treat a clean `typecheck` as necessary, not sufficient.

`npm run test` runs the Vitest suite (fast, in-process, no live server needed — see `docs/testing.md`). `npm run test:e2e` runs the Playwright suite separately; it's not part of the required gate, run it locally when a UI change is significant enough to warrant regenerating the README screenshots.

## Writing tests

Test files sit next to the code they test (`foo.ts` → `foo.test.ts`), not in a parallel directory. When fixing a bug, add a regression test that fails against the old code and passes against the fix — this project's history is full of examples of exactly this pattern (e.g. the Stop-button abort fix, the log-store memory-growth fix each shipped with a test that would have caught the original bug). Don't rely on manual verification alone for anything that can be expressed as a unit test; save manual/live-endpoint testing for behavior that genuinely can't be simulated (actual SSE streaming against a real model server, real compression byte sizes).

## Commit messages

Plain prose, no conventional-commit prefixes (no `fix:`/`feat:`), no AI-assistant co-author trailer. First line is a short imperative summary; the body (when there's more to say than the summary covers) explains *why*, not just what changed — what was broken, what the old behavior was, what the new behavior is. Look at recent `git log` output for the actual current style before writing a commit message from scratch.

## Before adding something new, check if it was already tried

This codebase has a real history of a feature being added, then reverted, then re-implemented differently once the first approach's tradeoffs became clear (`git log --oneline | grep -i revert` shows at least one: model selection was first built as a persisted `Conversation.modelOverride` field, reverted, and rebuilt as ephemeral session-only state — see `docs/data-model.md`'s note on this). Check git history before assuming a stale doc or your own first instinct reflects the current, considered design — the shipped code is the source of truth, not any comment or doc claiming intent.

## Where things live

- `src/lib/db/` — Dexie schema and tree/conversation operations (`docs/data-model.md`).
- `src/lib/llm/` — the LLM client, retry/refusal-filter subsystem, continuation (`docs/architecture.md`).
- `src/lib/image/` — client-side image compression, shared by the send path and the File Preview dialog.
- `src/hooks/` — orchestration: `use-chat-stream.ts` wires the LLM client into Dexie writes; `use-active-branch.ts` derives the visible message path.
- `src/components/chat/` — the conversation UI (sidebar, thread, message row, composer).
- `src/components/settings/` — the settings dialog and its four tabs.
- `src/store/` — Zustand stores: `settings-store` (active endpoint), `retry-filter-store`, `generation-defaults-store`, `log-store`. These are currently three separate stores, not one consolidated store, despite occasional discussion of merging them — check the actual files before assuming otherwise.
- `e2e/` — Playwright suite (`docs/testing.md`).
- `docs/` — this directory: architecture, data model, testing, and this guide. `README.md` stays product-facing; anything about *how the app is built* belongs here instead.
- `CHANGELOG.md` — what's shipped, in Keep a Changelog format. Add an entry under `## [Unreleased]` for any user-visible change.

## Docs stay in sync with the code, not the other way around

If you change behavior that one of the `docs/` files describes, update that file in the same change — don't leave it for later. A stale architecture doc is worse than no doc, because it actively misleads the next person (or agent) who reads it instead of the code. When in doubt about whether a doc still matches reality, grep the actual source before trusting the doc's prose.
