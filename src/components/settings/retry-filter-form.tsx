import { useMemo, useState } from "react"
import {
  RefreshCwIcon,
  FilterIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClockIcon,
  SparklesIcon,
  HelpCircleIcon,
  CheckIcon,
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

const COMMON_REFUSAL_PRESET = "I[''’]m sorry|cannot fulfill|as an AI"

export function RetryFilterForm() {
  const store = useRetryFilterStore()
  const [draft, setDraft] = useState<RetryPolicy>(() => policyFromStore(store))
  const [sampleText, setSampleText] = useState("I'm sorry, but I can't help with that request.")

  const update = (changes: Partial<RetryPolicy>) => setDraft((current) => ({ ...current, ...changes }))

  const isDirty = JSON.stringify(draft) !== JSON.stringify(policyFromStore(store))

  const handleSave = () => store.setPolicy(draft)
  const handleReset = () => setDraft(policyFromStore(store))

  const hasFlag = (flag: string) => draft.flags.includes(flag)
  const toggleFlag = (flag: string) => {
    const flagsSet = new Set(draft.flags.split(""))
    if (flagsSet.has(flag)) {
      flagsSet.delete(flag)
    } else {
      flagsSet.add(flag)
    }
    update({ flags: Array.from(flagsSet).join("") })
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
            <p className="font-semibold text-foreground">How Automatic Retries & Refusal Filtering Work</p>
            <p className="text-muted-foreground">
              When an LLM response matches your <span className="font-medium text-foreground">Regex pattern</span> (such as an AI refusal message) or times out, the output is discarded and automatically retried up to <span className="font-medium text-foreground">Max attempts</span>.
            </p>
          </div>
        </div>
      </div>

      {/* Section 1: Refusal Pattern & Tester */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 border-b pb-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FilterIcon className="size-4 text-muted-foreground" />
            Refusal Pattern Matching
          </div>
          {!draft.pattern && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => update({ pattern: COMMON_REFUSAL_PRESET, flags: "i" })}
            >
              <SparklesIcon className="size-3 text-amber-500" />
              Use common refusal pattern
            </Button>
          )}
        </div>

        <Field>
          <FieldLabel htmlFor="retry-pattern">Regex pattern</FieldLabel>
          <Input
            id="retry-pattern"
            value={draft.pattern}
            onChange={(e) => update({ pattern: e.target.value })}
            placeholder="I[''’]m sorry|cannot fulfill|as an AI"
          />
          <FieldDescription>
            Matches unwanted text in model responses to trigger an automatic discard and retry.
          </FieldDescription>
        </Field>

        <Field>
          <FieldLabel id="retry-flags-label">Flags</FieldLabel>
          <div className="flex flex-wrap gap-2 pt-1" aria-labelledby="retry-flags-label">
            <button
              type="button"
              onClick={() => toggleFlag("i")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                hasFlag("i")
                  ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                  : "border-input bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              <CheckIcon className={cn("size-3.5", hasFlag("i") ? "opacity-100" : "opacity-0")} />
              Case-insensitive (<code className="font-mono font-semibold">i</code>)
            </button>

            <button
              type="button"
              onClick={() => toggleFlag("m")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                hasFlag("m")
                  ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                  : "border-input bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              <CheckIcon className={cn("size-3.5", hasFlag("m") ? "opacity-100" : "opacity-0")} />
              Multiline (<code className="font-mono font-semibold">m</code>)
            </button>

            <button
              type="button"
              onClick={() => toggleFlag("s")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                hasFlag("s")
                  ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                  : "border-input bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              <CheckIcon className={cn("size-3.5", hasFlag("s") ? "opacity-100" : "opacity-0")} />
              Dot matches newline (<code className="font-mono font-semibold">s</code>)
            </button>
          </div>
          <FieldDescription>
            Select flags to customize how the regex pattern matches text.
          </FieldDescription>
        </Field>

        <Field className="rounded-lg border bg-muted/30 p-3">
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="sample-text" className="text-xs font-semibold">
              Test against sample text
            </FieldLabel>
            {matchResult === "empty" ? (
              <Badge variant="outline" className="gap-1 text-muted-foreground">
                <HelpCircleIcon className="size-3" />
                No pattern set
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
