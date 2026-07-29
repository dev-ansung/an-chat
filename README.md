<!-- prettier-ignore -->
<div align="center">

# An Chat

**An LLM chat interface that runs entirely in the browser, with no server or installation required.**

[Why An Chat](#why-an-chat) • [Features](#features) • [Getting started](#getting-started) • [Configuring an endpoint](#configuring-an-endpoint) • [Deploying your own](#deploying-your-own)

<img src="./docs/images/screenshot.png" alt="An Chat screenshot" width="800" />

</div>

An Chat connects to any OpenAI-compatible endpoint — [LM Studio](https://lmstudio.ai), [Ollama](https://ollama.com), llama.cpp, vLLM, [OpenRouter](https://openrouter.ai), or any other server implementing the `chat/completions` API — and provides branching conversations, multi-image input, auto-retry, and prompt continuation. It is a static site: there is no backend to install, configure, or run.

## Why An Chat

An Chat is a client-side application. It has no backend of its own; it calls your configured endpoint directly from the browser via `fetch`, and stores all state — conversations, branches, attachments, settings — in the browser's IndexedDB.

- **No installation.** The app is a static bundle. Open a deployed instance, or run `npm run dev` locally. There is no separate server process to manage.
- **Local data.** Conversations are stored in the browser's IndexedDB, not on a remote server. When used with a local model endpoint, no message content is sent over the network to a third party.
- **Standard protocol.** Any server implementing the OpenAI `chat/completions` schema works without an adapter or plugin. Multiple endpoints can be saved and switched between per conversation.

## Features

### Conversation branching

Regenerating a response creates a new branch rather than overwriting the previous one, and prior branches remain navigable. Editing a message updates it in place instead — see the branch-switcher for moving between alternate replies.

<img src="./docs/images/branching.png" alt="Branch navigation UI showing a sibling switcher between alternate responses" width="700" />

### Prompt continuation

Any assistant message can be extended in place, regardless of whether it was cut off by a token limit or completed normally.

### Multi-image input

A message can include multiple image attachments. Each attachment has an independent preview showing compression settings (max dimension, quality) and the resulting file size before sending.

<img src="./docs/images/compression-preview.png" alt="File preview dialog showing per-attachment compression sliders and resulting file size" width="700" />

### Auto-retry on refusals

Responses are automatically retried on timeout, or when they match one of your configured "refusal phrases" (plain text, no regex knowledge required — e.g. "I'm sorry" or "cannot fulfill"), up to a configurable number of attempts with backoff between retries.

### Per-conversation model and system prompt

Save multiple endpoints, each with its own model list. Pick a different model for the current chat session from the composer, and set a custom system prompt per conversation.

### Endpoint configuration

Multiple named endpoints (base URL, optional API key, model) can be saved, with one set as the default.

### Delete with undo

Deleting a message shows an undo action rather than a confirmation prompt.

### Static deployment

The app builds to static HTML/CSS/JS. A GitHub Actions workflow builds and publishes to GitHub Pages on push to `main`; the `dist/` output can be deployed to any static host.

## Getting started

```bash
npm install
npm run dev
```

Open the printed local URL, add an endpoint (see below), and start chatting.

## Configuring an endpoint

Open **Settings → Endpoints** and add:

- **Base URL** — e.g. `http://localhost:1234/v1` for [LM Studio](https://lmstudio.ai), `http://localhost:11434/v1` for [Ollama](https://ollama.com), or `https://openrouter.ai/api/v1` for [OpenRouter](https://openrouter.ai).
- **API key** — optional, only needed for hosted providers.
- **Model** — fetch the endpoint's model list, or enter one manually.

> [!TIP]
> Local servers often don't enable CORS by default. If requests fail from the browser, check your server's settings — LM Studio has a toggle in its server tab, Ollama uses the `OLLAMA_ORIGINS` environment variable.

You can save multiple endpoints and assign a different one to each conversation, or set one as the default. Retry behavior (refusal phrases, attempts, backoff) and generation defaults (temperature, max tokens, image compression) live in their own settings tabs, with the same per-conversation override pattern.

> [!NOTE]
> An Chat calls your configured endpoint directly from the browser — there's no proxy server in between. This means the endpoint itself must allow cross-origin requests from wherever An Chat is running; see the CORS tip above if a request fails.

## Deploying your own

An Chat is a static site with no server component, so it deploys anywhere that serves static files. A GitHub Actions workflow is included to build and publish to GitHub Pages on every push to `main`:

```bash
npm run build
```

The build output in `dist/` can also be deployed to any other static host (Netlify, Vercel, Cloudflare Pages, S3, etc).

## Tech stack

- [React](https://react.dev) + [Vite](https://vite.dev)
- [shadcn/ui](https://ui.shadcn.com) for components
- [Dexie](https://dexie.org) over IndexedDB for local persistence — no backend database
- [Vitest](https://vitest.dev) + [Playwright](https://playwright.dev) for tests

See [`docs/architecture.md`](./docs/architecture.md) for how it fits together, [`docs/data-model.md`](./docs/data-model.md) for the storage schema, [`docs/testing.md`](./docs/testing.md) for the test strategy, and [`docs/contributing.md`](./docs/contributing.md) if you're making changes.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Lint the codebase |
| `npm run format` | Format with Prettier |
| `npm run typecheck` | Type-check without building |
| `npm run test` | Run the Vitest suite |
| `npm run test:e2e` | Run the Playwright end-to-end suite |
