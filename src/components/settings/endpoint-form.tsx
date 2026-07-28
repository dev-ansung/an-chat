import { useState } from "react"
import { nanoid } from "nanoid"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"

import { db } from "@/lib/db/schema"
import type { EndpointConfig } from "@/lib/db/schema"
import { deleteEndpointConfig, saveEndpointConfig } from "@/lib/db/settings"
import { fetchModels } from "@/lib/llm/openai-compatible-client"
import { useSettingsStore } from "@/store/settings-store"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Trash2Icon } from "lucide-react"

function emptyEndpoint(): EndpointConfig {
  return {
    id: nanoid(),
    name: "",
    baseUrl: "",
    apiKey: null,
    defaultModel: null,
    isDefault: false,
  }
}

function EndpointEditor({ endpoint }: { endpoint: EndpointConfig }) {
  const [draft, setDraft] = useState(endpoint)
  const [modelOptions, setModelOptions] = useState<string[]>(
    endpoint.defaultModel ? [endpoint.defaultModel] : []
  )
  const [fetchingModels, setFetchingModels] = useState(false)
  const refreshSettings = useSettingsStore((state) => state.refresh)

  const save = async (changes: Partial<EndpointConfig> = {}) => {
    const next = { ...draft, ...changes }
    setDraft(next)
    await saveEndpointConfig(next)
    await refreshSettings()
  }

  const handleFetchModels = async () => {
    if (!draft.baseUrl) {
      toast.error("Enter a base URL first")
      return
    }
    setFetchingModels(true)
    try {
      const models = await fetchModels(draft.baseUrl, draft.apiKey)
      setModelOptions(models.map((m) => m.id))
      if (models.length === 0) {
        toast.info("No models returned by the endpoint")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to fetch models")
    } finally {
      setFetchingModels(false)
    }
  }

  const handleDelete = async () => {
    await deleteEndpointConfig(draft.id)
    await refreshSettings()
  }

  return (
    <FieldGroup className="rounded-lg border p-4">
      <Field>
        <FieldLabel htmlFor={`name-${draft.id}`}>Name</FieldLabel>
        <Input
          id={`name-${draft.id}`}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          onBlur={() => save()}
          placeholder="LM Studio"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={`base-url-${draft.id}`}>Base URL</FieldLabel>
        <Input
          id={`base-url-${draft.id}`}
          value={draft.baseUrl}
          onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
          onBlur={() => save()}
          placeholder="http://localhost:1234/v1"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={`api-key-${draft.id}`}>API key</FieldLabel>
        <Input
          id={`api-key-${draft.id}`}
          type="password"
          value={draft.apiKey ?? ""}
          onChange={(e) => setDraft({ ...draft, apiKey: e.target.value || null })}
          onBlur={() => save()}
          placeholder="optional"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={`model-${draft.id}`}>Default model</FieldLabel>
        <div className="flex gap-2">
          <Select
            value={draft.defaultModel ?? undefined}
            onValueChange={(value) => {
              void save({ defaultModel: value as string })
            }}
          >
            <SelectTrigger id={`model-${draft.id}`} className="flex-1">
              <SelectValue placeholder="Select a model" />
            </SelectTrigger>
            <SelectContent>
              {modelOptions.map((model) => (
                <SelectItem key={model} value={model}>
                  {model}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={handleFetchModels} disabled={fetchingModels}>
            {fetchingModels ? "Fetching..." : "Fetch models"}
          </Button>
        </div>
        <FieldDescription>
          If fetching fails, type the model id directly:
        </FieldDescription>
        <Input
          value={draft.defaultModel ?? ""}
          onChange={(e) => setDraft({ ...draft, defaultModel: e.target.value || null })}
          onBlur={() => save()}
          placeholder="model-id"
        />
      </Field>

      <Field orientation="horizontal">
        <FieldLabel htmlFor={`default-${draft.id}`}>Set as default</FieldLabel>
        <input
          id={`default-${draft.id}`}
          type="checkbox"
          checked={draft.isDefault}
          onChange={(e) => {
            void save({ isDefault: e.target.checked })
          }}
        />
      </Field>

      <Field orientation="horizontal">
        <FieldLabel htmlFor={`vision-${draft.id}`}>Default model supports vision</FieldLabel>
        <input
          id={`vision-${draft.id}`}
          type="checkbox"
          disabled={!draft.defaultModel}
          checked={!!draft.defaultModel && !!draft.visionModels?.includes(draft.defaultModel)}
          onChange={(e) => {
            const model = draft.defaultModel
            if (!model) return
            const current = draft.visionModels ?? []
            const next = e.target.checked
              ? Array.from(new Set([...current, model]))
              : current.filter((m) => m !== model)
            void save({ visionModels: next })
          }}
        />
      </Field>
      <FieldDescription>
        Most local servers don&apos;t expose vision capability via /models, so mark it manually.
      </FieldDescription>

      <Separator />

      <Button type="button" variant="destructive" size="sm" onClick={handleDelete} className="w-fit">
        <Trash2Icon className="size-4" />
        Remove endpoint
      </Button>
    </FieldGroup>
  )
}

export function EndpointForm() {
  const endpoints = useLiveQuery(() => db.endpointConfigs.toArray(), [])
  const refreshSettings = useSettingsStore((state) => state.refresh)

  const addEndpoint = async () => {
    const created = emptyEndpoint()
    created.isDefault = (endpoints?.length ?? 0) === 0
    await saveEndpointConfig(created)
    await refreshSettings()
  }

  return (
    <div className="flex flex-col gap-4">
      {(endpoints ?? []).map((endpoint) => (
        <EndpointEditor key={endpoint.id} endpoint={endpoint} />
      ))}
      <Button type="button" variant="outline" onClick={addEndpoint} className="w-fit">
        Add endpoint
      </Button>
    </div>
  )
}
