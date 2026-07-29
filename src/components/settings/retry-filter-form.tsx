import { useEffect, useMemo, useState } from "react"
import {
  RefreshCwIcon,
  FilterIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClockIcon,
  SparklesIcon,
  HelpCircleIcon,
  PlusIcon,
  XIcon,
} from "lucide-react"

import { useRetryFilterStore, type RetryFilterState } from "@/store/retry-filter-store"
import type { RetryPolicy } from "@/lib/llm/retry"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

function policyFromStore(store: RetryFilterState): RetryPolicy {
  const { setPolicy: _setPolicy, ...policy } = store
  return policy
}

const COMMON_REFUSAL_PHRASES = [
  "I'm sorry",
  "cannot fulfill",
  "as an AI",
  "I cannot help",
]

function parsePhrases(pattern: string): string[] {
  if (!pattern.trim()) return []
  return pattern
    .split("|")
    .map((p) => p.replace(/\\([.*+?^${}()|[\]\\])/g, "$1").trim())
    .filter(Boolean)
}

function phrasesToPattern(phrases: string[]): string {
  return phrases
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")
}

export function RetryFilterForm({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const store = useRetryFilterStore()
  const [draft, setDraft] = useState<RetryPolicy>(() => policyFromStore(store))
  const [newPhrase, setNewPhrase] = useState("")
  const [sampleText, setSampleText] = useState("I'm sorry, but I can't help with that request.")

  const phrases = useMemo(() => parsePhrases(draft.pattern), [draft.pattern])

  const update = (changes: Partial<RetryPolicy>) => setDraft((current) => ({ ...current, ...changes }))

  const isDirty = JSON.stringify(draft) !== JSON.stringify(policyFromStore(store))

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const handleSave = () => store.setPolicy(draft)
  const handleReset = () => {
    setDraft(policyFromStore(store))
    setNewPhrase("")
  }

  const handleAddPhrase = (phraseToAdd?: string) => {
    const text = (phraseToAdd ?? newPhrase).trim()
    if (!text) return
    const existing = parsePhrases(draft.pattern)
    if (!existing.includes(text)) {
      const updatedPattern = phrasesToPattern([...existing, text])
      update({ pattern: updatedPattern })
    }
    if (!phraseToAdd) {
      setNewPhrase("")
    }
  }

  const handleRemovePhrase = (phraseToRemove: string) => {
    const existing = parsePhrases(draft.pattern)
    const updated = existing.filter((p) => p !== phraseToRemove)
    update({ pattern: phrasesToPattern(updated) })
  }

  const handleAddPresets = () => {
    const existing = parsePhrases(draft.pattern)
    const combined = Array.from(new Set([...existing, ...COMMON_REFUSAL_PHRASES]))
    update({ pattern: phrasesToPattern(combined), flags: "i" })
  }

  const ignoreCase = draft.flags.includes("i")

  const toggleIgnoreCase = () => {
    update({ flags: ignoreCase ? "" : "i" })
  }

  const matchResult = useMemo(() => {
    if (!draft.pattern.trim()) {
      return "empty"
    }
    try {
      const regex = new RegExp(draft.pattern, draft.flags)
      return regex.test(sampleText)
    } catch {
      return "invalid"
    }
  }, [draft.pattern, draft.flags, sampleText])

  return (
    <FieldGroup className="space-y-5">
      {/* Informational banner explaining how automatic retries work */}
      <div className="rounded-lg border bg-card p-3.5 text-card-foreground shadow-xs">
        <div className="flex items-start gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <RefreshCwIcon className="size-4" />
          </div>
          <div className="space-y-1 text-xs leading-relaxed">
            <p className="font-semibold text-foreground">How Automatic Refusal Retries Work</p>
            <p className="text-muted-foreground">
              When an LLM response contains any of your <span className="font-medium text-foreground">Refusal phrases</span> or times out, the response is discarded immediately and automatically retried up to <span className="font-medium text-foreground">Max attempts</span>.
            </p>
          </div>
        </div>
      </div>

      {/* Section 1: Refusal Phrases */}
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
            onClick={handleAddPresets}
          >
            <SparklesIcon className="size-3 text-amber-500" />
            Add common refusal phrases
          </Button>
        </div>

        {/* Phrase List */}
        <div className="space-y-2">
          <div className="flex gap-2">
            <Input
              value={newPhrase}
              onChange={(e) => setNewPhrase(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  handleAddPhrase()
                }
              }}
              placeholder="Add text to match (e.g. I'm sorry)"
              className="text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleAddPhrase()}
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
                    onClick={() => handleRemovePhrase(phrase)}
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

        {/* Case Sensitivity Toggle */}
        <Field className="pt-1">
          <FieldLabel id="case-sensitivity-label">Case Sensitivity</FieldLabel>
          <div className="flex items-center gap-2 pt-1" aria-labelledby="case-sensitivity-label">
            <button
              type="button"
              onClick={toggleIgnoreCase}
              className={cn(
                "inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                ignoreCase
                  ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                  : "border-input bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              Ignore case (recommended)
            </button>
          </div>
          <FieldDescription>
            {ignoreCase
              ? "Matches regardless of uppercase or lowercase (e.g. 'sorry' matches 'Sorry' and 'SORRY')."
              : "Matches exact case only."}
          </FieldDescription>
        </Field>

        {/* Direct Regex Pattern (for testing / advanced sync) */}
        <Field className="pt-1">
          <FieldLabel htmlFor="retry-pattern">Regex pattern</FieldLabel>
          <Input
            id="retry-pattern"
            value={draft.pattern}
            onChange={(e) => update({ pattern: e.target.value })}
            placeholder="I[''’]m sorry|cannot fulfill|as an AI"
            className="font-mono text-xs"
          />
          <FieldDescription>
            Generated regex pattern from your refusal phrases list.
          </FieldDescription>
        </Field>

        {/* Interactive Live Tester */}
        <Field className="rounded-lg border bg-muted/30 p-3">
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="sample-text" className="text-xs font-semibold">
              Test against sample text
            </FieldLabel>
            {matchResult === "empty" ? (
              <Badge variant="outline" className="gap-1 text-muted-foreground">
                <HelpCircleIcon className="size-3" />
                No phrases defined
              </Badge>
            ) : matchResult === "invalid" ? (
              <Badge variant="destructive" className="gap-1">
                <AlertTriangleIcon className="size-3" />
                Invalid regex syntax
              </Badge>
            ) : matchResult === true ? (
              <Badge className="gap-1 border-amber-500/30 bg-amber-500/15 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <AlertTriangleIcon className="size-3" />
                Match found - Response will be discarded &amp; retried
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2Icon className="size-3" />
                Clean response - No match, response will be accepted
              </Badge>
            )}
          </div>
          <Input
            id="sample-text"
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            className="mt-2 bg-background text-xs"
          />
        </Field>
      </div>

      {/* Section 2: Timing & Retry Limits */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 border-b pb-1.5 text-sm font-semibold">
          <ClockIcon className="size-4 text-muted-foreground" />
          Retry Limits &amp; Timing
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="max-attempts">Max attempts</FieldLabel>
            <Input
              id="max-attempts"
              type="number"
              min={1}
              value={draft.maxAttempts}
              onChange={(e) => update({ maxAttempts: Number(e.target.value) || 1 })}
            />
            <FieldDescription>Total attempts allowed (initial request + retries).</FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="timeout-ms">Per-attempt timeout (ms)</FieldLabel>
            <Input
              id="timeout-ms"
              type="number"
              min={0}
              value={draft.timeoutMs}
              onChange={(e) => update({ timeoutMs: Number(e.target.value) || 0 })}
            />
            <FieldDescription>Maximum time per attempt (0 to disable timeout).</FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="backoff-base">Backoff base (ms)</FieldLabel>
            <Input
              id="backoff-base"
              type="number"
              min={0}
              value={draft.backoffBaseMs}
              onChange={(e) => update({ backoffBaseMs: Number(e.target.value) || 0 })}
            />
            <FieldDescription>Initial delay before the first retry attempt.</FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="backoff-multiplier">Backoff multiplier</FieldLabel>
            <Input
              id="backoff-multiplier"
              type="number"
              min={1}
              step={0.1}
              value={draft.backoffMultiplier}
              onChange={(e) => update({ backoffMultiplier: Number(e.target.value) || 1 })}
            />
            <FieldDescription>Exponential multiplier for delay on consecutive retries.</FieldDescription>
          </Field>
        </div>
      </div>

      <Separator />

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleReset} disabled={!isDirty}>
          Reset
        </Button>
        <Button type="button" size="sm" onClick={handleSave} disabled={!isDirty}>
          Save
        </Button>
      </div>
    </FieldGroup>
  )
}
