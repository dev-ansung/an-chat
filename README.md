# An Chat

## Features

- support local llm endpoint eg. llm studio
- support prompt continuation
- support image input (auto configurable compression and base64 encoding)
- support chat branching
- support chat delete/redo
- support auto retry on timeout/unwanted response(regex filter)

## Skills

- npx skills add dev-ansung/an-skills --skill shadcn
- npx skills add https://github.com/openai/skills --skill chatgpt-apps

## endpoint usage example

```bash
curl http://localhost:1234/api/v1/chat \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen/qwen3.5-4b",
    "system_prompt": "You answer only in rhymes.",
    "input": "What is your favorite color?"
}'
```
