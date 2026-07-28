import { useMemo, useState } from "react"

import { useRetryFilterStore } from "@/store/retry-filter-store"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

export function RetryFilterForm() {
  const policy = useRetryFilterStore()
  const [sampleText, setSampleText] = useState("I'm sorry, but I can't help with that request.")

  const matchResult = useMemo(() => {
    if (!policy.pattern) {
      return null
    }
    try {
      const regex = new RegExp(policy.pattern, policy.flags)
      return regex.test(sampleText)
    } catch {
      return "invalid"
    }
  }, [policy.pattern, policy.flags, sampleText])

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="retry-pattern">Regex pattern</FieldLabel>
        <Input
          id="retry-pattern"
          value={policy.pattern}
          onChange={(e) => policy.setPolicy({ pattern: e.target.value })}
          placeholder="I['’]m sorry"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="retry-flags">Flags</FieldLabel>
        <Input
          id="retry-flags"
          value={policy.flags}
          onChange={(e) => policy.setPolicy({ flags: e.target.value })}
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
          value={policy.maxAttempts}
          onChange={(e) => policy.setPolicy({ maxAttempts: Number(e.target.value) || 1 })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="backoff-base">Backoff base (ms)</FieldLabel>
        <Input
          id="backoff-base"
          type="number"
          min={0}
          value={policy.backoffBaseMs}
          onChange={(e) => policy.setPolicy({ backoffBaseMs: Number(e.target.value) || 0 })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="backoff-multiplier">Backoff multiplier</FieldLabel>
        <Input
          id="backoff-multiplier"
          type="number"
          min={1}
          step={0.1}
          value={policy.backoffMultiplier}
          onChange={(e) => policy.setPolicy({ backoffMultiplier: Number(e.target.value) || 1 })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="timeout-ms">Per-attempt timeout (ms)</FieldLabel>
        <Input
          id="timeout-ms"
          type="number"
          min={0}
          value={policy.timeoutMs}
          onChange={(e) => policy.setPolicy({ timeoutMs: Number(e.target.value) || 0 })}
        />
        <FieldDescription>Set to 0 to disable the per-attempt timeout.</FieldDescription>
      </Field>
    </FieldGroup>
  )
}
