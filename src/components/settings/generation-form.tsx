import { useState } from "react"

import {
  useGenerationDefaultsStore,
  type GenerationDefaults,
  type GenerationDefaultsState,
} from "@/store/generation-defaults-store"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

function defaultsFromStore(store: GenerationDefaultsState): GenerationDefaults {
  const { setDefaults: _setDefaults, ...defaults } = store
  return defaults
}

export function GenerationForm() {
  const store = useGenerationDefaultsStore()
  const [draft, setDraft] = useState<GenerationDefaults>(() => defaultsFromStore(store))

  const update = (changes: Partial<GenerationDefaults>) =>
    setDraft((current) => ({ ...current, ...changes }))

  const isDirty = JSON.stringify(draft) !== JSON.stringify(defaultsFromStore(store))

  const handleSave = () => store.setDefaults(draft)
  const handleReset = () => setDraft(defaultsFromStore(store))

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="temperature">Temperature: {draft.temperature.toFixed(2)}</FieldLabel>
        <Slider
          id="temperature"
          value={[draft.temperature]}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v
            update({ temperature: next })
          }}
          min={0}
          max={2}
          step={0.05}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="max-tokens">Max tokens</FieldLabel>
        <Input
          id="max-tokens"
          type="number"
          min={1}
          value={draft.maxTokens}
          onChange={(e) => update({ maxTokens: Number(e.target.value) || 1 })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="image-max-dimension">
          Image max dimension: {draft.imageMaxDimension}px
        </FieldLabel>
        <Slider
          id="image-max-dimension"
          value={[draft.imageMaxDimension]}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v
            update({ imageMaxDimension: next })
          }}
          min={256}
          max={4032}
          step={16}
        />
        <FieldDescription>Default max dimension for newly attached images.</FieldDescription>
      </Field>

      <Field>
        <FieldLabel htmlFor="image-quality">Image quality: {draft.imageQuality}%</FieldLabel>
        <Slider
          id="image-quality"
          value={[draft.imageQuality]}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v
            update({ imageQuality: next })
          }}
          min={10}
          max={100}
          step={5}
        />
        <FieldDescription>Default compression quality for newly attached images.</FieldDescription>
      </Field>

      <Field orientation="horizontal">
        <FieldLabel htmlFor="think-default">Think mode default</FieldLabel>
        <input
          id="think-default"
          type="checkbox"
          checked={draft.thinkDefault}
          onChange={(e) => update({ thinkDefault: e.target.checked })}
        />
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
