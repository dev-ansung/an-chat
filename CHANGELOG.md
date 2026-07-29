# Changelog

All notable changes to this project are documented here, in the style of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This project doesn't currently do versioned releases, so everything lives under `[Unreleased]`.

## [Unreleased]

### Added

- Multi-image message input, with per-attachment compression preview (max dimension and quality sliders, real compressed byte size shown before sending).
- Conversation branching: edit or regenerate to create alternate replies, with a branch-switcher to navigate between them.
- Unconditional prompt continuation — extend any assistant message in place, regardless of whether it was cut off or completed normally.
- Auto-retry with a refusal-phrase filter and configurable backoff.
- Multiple named endpoint configs, switchable per conversation, with a "Fetch models" lookup against the endpoint's `/models` route.
- Delete-with-undo for messages (toast action, not a confirmation dialog).
- Static deployment via GitHub Actions to GitHub Pages, plus a Playwright suite that doubles as the source of this README's screenshots.
- Per-conversation custom system prompt, set via a dialog opened from the AI avatar icon.
- Per-attachment file preview modal (images and text files), with copy/download actions.
- A Settings → Logs tab for in-app debugging of request/response and DB activity, with size- and count-capped, base64-redacted log entries.
- Export a message's conversation path as a downloadable transcript, and "Branch from here" to fork a new conversation rooted at any message.
- A dirty-state confirmation prompt before discarding unsaved edits in any Settings tab.
- A welcome view for when no conversation is selected, replacing a plain empty-state message.
- A model-selection dropdown in the composer for picking a model per browser session (not persisted — see `docs/data-model.md`).

### Changed

- Retry filtering moved from a raw regex-pattern-and-flags UI to a plain-text list of refusal phrases with a single "Ignore case" toggle; phrases are escaped and compiled to regex internally, but the user never writes or sees regex.
- The refusal-phrase check now runs against each streamed chunk as it arrives, aborting the in-flight request immediately on a match instead of waiting for the full response before deciding to retry.
- Editing a message now updates its content in place instead of creating a new branch — later messages in the thread are no longer disconnected or truncated by an edit, and saving an edit no longer auto-triggers a new generation.
- The composer requires `Cmd+Enter`/`Ctrl+Enter` to send; plain `Enter` inserts a newline.
- The model-selector button moved to sit between the Vision badge and the system-prompt button in the composer's control row.
- Chat completion requests default `reasoning_effort` to `"none"`, disabling automatic reasoning/thinking output on models that support it.
- Large components (`composer.tsx`, `message-row.tsx`, the retry-filter form) were decomposed into smaller sub-components and hooks (`useComposerAttachments`, `MessageAttachmentGrid`, `MessageContentMarkdown`, `RefusalPhraseListEditor`, and others) to narrow re-render scope and make pieces independently testable.
- Streaming event handling was decoupled from direct IndexedDB mutations in `use-chat-stream.ts`.
- Message-tree traversal (`getPathToLeaf`, descendant collection) now uses indexed Dexie queries instead of loading and filtering full tables in memory.
- The composer's Delete button now only appears (enabled) on the last message of a thread; the DB-layer logic that reassigned the active leaf to a surviving sibling branch was simplified since that case is no longer reachable through the UI.
- Model selection was tried as a persisted `Conversation.modelOverride` field, then deliberately reverted in favor of in-memory, session-only state that resets on reload or when switching conversations.
- Image/file attachments moved off `Message.content` (inline base64/text) into a separate, reference-counted `attachmentBlobs` table (Dexie `version(2)`, with an upgrade path that migrates existing conversations automatically on first load). Forking or duplicating a conversation now shares the same attachment blob instead of physically copying its bytes, and a conversation's blobs are only reclaimed once no conversation references them anymore. Existing large histories may take a moment to migrate on first load after upgrading, since it walks every stored message once.

### Fixed

- The Stop button now actually cancels the in-flight request (the abort signal wasn't reaching the underlying fetch/stream, so streaming only *appeared* to stop). The per-message elapsed-time ticker also no longer runs forever after an abort, since message status now correctly transitions out of `"streaming"`.
- Assistant message stats (tokens, tokens/sec, generation time) now update live while streaming and persist real values from the endpoint's response, instead of only ever showing elapsed time.
- Fixed a memory leak from attachment blob URLs never being revoked in the composer.
- Fixed unbounded memory growth in the debug-logging system: base64 image content and full request/row payloads were being retained without a size limit (only a count cap existed); logged payloads are now redacted and size-capped per entry.
- Fixed the sidebar's active-conversation highlight never appearing, caused by reading route params from a component that wasn't nested under the matched route.
- Fixed a viewport scroll jump when clicking Regenerate, caused by layout containment on message items combined with an incorrect scroll-anchor target.
- Editing a message with attachments no longer drops the attachments if the edit only changes the text.
- Fixed the endpoint settings form silently losing the "set as default" flag when "Fetch models" corrected the base URL right before a model was picked.
- Fixed the composer showing a duplicate focus ring/box around the message input.
- Fixed a long system prompt growing the AI System Prompt dialog past the viewport, pushing the Save/Cancel buttons out of reach; the dialog now caps its height and scrolls internally instead.
- Fixed the conversation sidebar having no way to open on narrow viewports (no trigger button was rendered, only an inaccessible keyboard shortcut); the composer toolbar and per-message action row now wrap instead of overflowing horizontally, and the Settings tab strip scrolls instead of clipping.

### Removed

- All user-facing regex input (pattern and flags fields, regex terminology) from the Retry & Filters settings tab.
- The Tools and Think (reasoning-mode) UI from the composer and Generation defaults tab — neither was backed by real functionality.
- The redundant model-name badge below the composer (the model dropdown already shows the selected model).
- Auto-redirect to the most recently updated conversation on load; visiting with no conversation selected now shows the welcome view instead.
