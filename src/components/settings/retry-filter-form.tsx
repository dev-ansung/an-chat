import { useMemo, useState } from "react"

import { useRetryFilterStore, type RetryFilterState } from "@/store/retry-filter-store"
import type { RetryPolicy } from "@/lib/llm/retry"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

function policyFromStore(store: RetryFilterState): RetryPolicy {
  const { setPolicy: _setPolicy, ...policy } = store
  return policy
}

export function RetryFilterForm() {
  const store = useRetryFilterStore()
  const [draft, setDraft] = useState<RetryPolicy>(() => policyFromStore(store))
  const [sampleText, setSampleText] = useState("I'm sorry, but I can't help with that request.")

  const update = (changes: Partial<RetryPolicy>) => setDraft((current) => ({ ...current, ...changes }))

  const isDirty = JSON.stringify(draft) !== JSON.stringify(policyFromStore(store))

  const handleSave = () => store.setPolicy(draft)
  const handleReset = () => setDraft(policyFromStore(store))

  const matchResult = useMemo(() => {
    if (!draft.pattern) {
      return null
    }
    try {
      const regex = new RegExp(draft.pattern, draft.flags)
      return regex.test(sampleText)
    } catch {
      return "invalid"
    }
  }, [draft.pattern, draft.flags, sampleText])

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="retry-pattern">Regex pattern</FieldLabel>
        <Input
          id="retry-pattern"
          value={draft.pattern}
          onChange={(e) => update({ pattern: e.target.value })}
          placeholder="I['’]m sorry"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="retry-flags">Flags</FieldLabel>
        <Input
          id="retry-flags"
          value={draft.flags}
          onChange={(e) => update({ flags: e.target.value })}
          placeholder="i"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="sample-text">Test against sample text</FieldLabel>
        <Input id="sample-text" value={sampleText} onChange={(e) => setSampleText(e.target.value)} />
        {matchResult === "invalid" ? (
          <Badge variant="destructive">Invalid regex</Badge>
        ) : matchResult === true ? (
          <Badge variant="destructive">Match</Badge>
        ) : (
          <Badge variant="secondary">No match</Badge>
        )}
      </Field>

      <Field>
        <FieldLabel htmlFor="max-attempts">Max attempts</FieldLabel>
        <Input
          id="max-attempts"
          type="number"
          min={1}
          value={draft.maxAttempts}
          onChange={(e) => update({ maxAttempts: Number(e.target.value) || 1 })}
        />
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
        <FieldDescription>Set to 0 to disable the per-attempt timeout.</FieldDescription>
      </Field>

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
