import { useEffect, useRef, useState } from "react"

import { InputGroup, InputGroupTextarea } from "@/components/ui/input-group"
import { Button } from "@/components/ui/button"

interface EditMessageFormProps {
  model?: string | null
  initialText: string
  onSave: (text: string) => void
  onDiscard: () => void
}

export function EditMessageForm({ model, initialText, onSave, onDiscard }: EditMessageFormProps) {
  const [text, setText] = useState(initialText)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(0, 0)
  }, [])

  return (
    <div className="w-full">
      {model && <div className="mb-1 text-xs text-muted-foreground">{model}</div>}
      <InputGroup className="border-blue-500 ring-1 ring-blue-500">
        <InputGroupTextarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault()
              onDiscard()
            } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              onSave(text)
            }
          }}
          rows={4}
          className="text-sm leading-relaxed"
        />
      </InputGroup>
      <div className="mt-2 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onDiscard}>
          Discard (Esc)
        </Button>
        <Button size="sm" onClick={() => onSave(text)}>
          Save (&#8984;Enter)
        </Button>
      </div>
    </div>
  )
}
