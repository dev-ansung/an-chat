import { useState } from "react"
import { FilterIcon, PlusIcon, SparklesIcon, XIcon } from "lucide-react"

import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

interface RefusalPhraseListEditorProps {
  phrases: string[]
  onAddPhrase: (phrase: string) => void
  onRemovePhrase: (phrase: string) => void
  onAddPresets: () => void
}

export function RefusalPhraseListEditor({
  phrases,
  onAddPhrase,
  onRemovePhrase,
  onAddPresets,
}: RefusalPhraseListEditorProps) {
  const [newPhrase, setNewPhrase] = useState("")

  const handleAdd = () => {
    if (newPhrase.trim()) {
      onAddPhrase(newPhrase)
      setNewPhrase("")
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 border-b pb-1.5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <FilterIcon className="size-4 text-muted-foreground" />
          Refusal Phrases
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1 text-xs"
          onClick={onAddPresets}
        >
          <SparklesIcon className="size-3 text-amber-500" />
          Add common refusal phrases
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex gap-2">
          <Input
            value={newPhrase}
            onChange={(e) => setNewPhrase(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                handleAdd()
              }
            }}
            placeholder="Add text to match (e.g. I'm sorry)"
            className="text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAdd}
            disabled={!newPhrase.trim()}
            className="gap-1 text-xs"
          >
            <PlusIcon className="size-3.5" />
            Add
          </Button>
        </div>

        {phrases.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 rounded-lg border bg-muted/20 p-2.5">
            {phrases.map((phrase) => (
              <Badge
                key={phrase}
                variant="secondary"
                className="gap-1.5 py-1 text-xs font-normal"
              >
                <span>{phrase}</span>
                <button
                  type="button"
                  onClick={() => onRemovePhrase(phrase)}
                  className="rounded-full p-0.5 hover:bg-muted-foreground/20 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <XIcon className="size-3" />
                  <span className="sr-only">Remove {phrase}</span>
                </button>
              </Badge>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">
            No refusal phrases added yet. Add phrases above or use the common preset.
          </p>
        )}
      </div>
    </div>
  )
}
