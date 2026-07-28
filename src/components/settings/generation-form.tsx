import { useGenerationDefaultsStore } from "@/store/generation-defaults-store"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
import { Input } from "@/components/ui/input"

export function GenerationForm() {
  const defaults = useGenerationDefaultsStore()

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="temperature">Temperature: {defaults.temperature.toFixed(2)}</FieldLabel>
        <Slider
          id="temperature"
          value={[defaults.temperature]}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v
            defaults.setDefaults({ temperature: next })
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
          value={defaults.maxTokens}
          onChange={(e) => defaults.setDefaults({ maxTokens: Number(e.target.value) || 1 })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="image-max-dimension">
          Image max dimension: {defaults.imageMaxDimension}px
        </FieldLabel>
        <Slider
          id="image-max-dimension"
          value={[defaults.imageMaxDimension]}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v
            defaults.setDefaults({ imageMaxDimension: next })
          }}
          min={256}
          max={4032}
          step={16}
        />
        <FieldDescription>Default max dimension for newly attached images.</FieldDescription>
      </Field>

      <Field>
        <FieldLabel htmlFor="image-quality">Image quality: {defaults.imageQuality}%</FieldLabel>
        <Slider
          id="image-quality"
          value={[defaults.imageQuality]}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v
            defaults.setDefaults({ imageQuality: next })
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
          checked={defaults.thinkDefault}
          onChange={(e) => defaults.setDefaults({ thinkDefault: e.target.checked })}
        />
      </Field>
    </FieldGroup>
  )
}
