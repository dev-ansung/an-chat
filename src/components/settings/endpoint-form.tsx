import { useEffect, useState } from "react"
import { nanoid } from "nanoid"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { ChevronLeftIcon, ChevronRightIcon, StarIcon } from "lucide-react"

import { db } from "@/lib/db/schema"
import type { EndpointConfig } from "@/lib/db/schema"
import { deleteEndpointConfig, saveEndpointConfig } from "@/lib/db/settings"
import { resolveModels } from "@/lib/llm/openai-compatible-client"
import { useSettingsStore } from "@/store/settings-store"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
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

function EndpointEditor({
  endpoint,
  isNew,
  onDone,
  onDirtyChange,
}: {
  endpoint: EndpointConfig
  isNew: boolean
  onDone: () => void
  onDirtyChange?: (dirty: boolean) => void
}) {
  const [draft, setDraft] = useState(endpoint)
  const [modelOptions, setModelOptions] = useState<string[]>(
    endpoint.availableModels ?? (endpoint.defaultModel ? [endpoint.defaultModel] : [])
  )
  const [fetchingModels, setFetchingModels] = useState(false)
  const [saving, setSaving] = useState(false)
  const refreshSettings = useSettingsStore((state) => state.refresh)

  const isDirty = JSON.stringify(draft) !== JSON.stringify(endpoint)

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  // Local-only edits until "Save" is clicked - the draft never touches
  // Dexie on its own, so there is no interleaved-autosave race between
  // "Fetch models" correcting the base URL, picking a model, etc.
  const update = (changes: Partial<EndpointConfig>) => setDraft((current) => ({ ...current, ...changes }))

  const handleFetchModels = async () => {
    if (!draft.baseUrl) {
      toast.error("Enter a base URL first")
      return
    }
    setFetchingModels(true)
    try {
      const { baseUrl, models } = await resolveModels(draft.baseUrl, draft.apiKey)
      const modelIds = models.map((m) => m.id)
      setModelOptions(modelIds)
      update({
        availableModels: modelIds,
        ...(baseUrl !== draft.baseUrl ? { baseUrl } : {}),
      })
      if (models.length === 0) {
        toast.info("No models returned by the endpoint")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to fetch models")
    } finally {
      setFetchingModels(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await saveEndpointConfig(draft)
      await refreshSettings()
      toast.success("Endpoint saved")
      onDone()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    await deleteEndpointConfig(draft.id)
    await refreshSettings()
    onDone()
  }

  return (
    <FieldGroup className="rounded-lg border p-4">
      <Button type="button" variant="ghost" size="sm" onClick={onDone} className="w-fit -ml-2">
        <ChevronLeftIcon className="size-4" />
        Back to endpoints
      </Button>

      <Field>
        <FieldLabel htmlFor={`name-${draft.id}`}>Name</FieldLabel>
        <Input
          id={`name-${draft.id}`}
          value={draft.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="LM Studio"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={`base-url-${draft.id}`}>Base URL</FieldLabel>
        <Input
          id={`base-url-${draft.id}`}
          value={draft.baseUrl}
          onChange={(e) => update({ baseUrl: e.target.value })}
          placeholder="http://localhost:1234/v1"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={`api-key-${draft.id}`}>API key</FieldLabel>
        <Input
          id={`api-key-${draft.id}`}
          type="password"
          value={draft.apiKey ?? ""}
          onChange={(e) => update({ apiKey: e.target.value || null })}
          placeholder="optional"
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={`model-${draft.id}`}>Default model</FieldLabel>
        <div className="flex gap-2">
          <Select
            value={draft.defaultModel ?? undefined}
            onValueChange={(value) => update({ defaultModel: value as string })}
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
        <FieldDescription>If fetching fails, type the model id directly:</FieldDescription>
        <Input
          value={draft.defaultModel ?? ""}
          onChange={(e) => update({ defaultModel: e.target.value || null })}
          placeholder="model-id"
        />
      </Field>

      <Field orientation="horizontal">
        <FieldLabel htmlFor={`default-${draft.id}`}>Set as default</FieldLabel>
        <input
          id={`default-${draft.id}`}
          type="checkbox"
          checked={draft.isDefault}
          onChange={(e) => update({ isDefault: e.target.checked })}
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
            update({ visionModels: next })
          }}
        />
      </Field>
      <FieldDescription>
        Most local servers don&apos;t expose vision capability via /models, so mark it manually.
      </FieldDescription>

      <Separator />

      <div className="flex items-center justify-between">
        {isNew ? (
          <div />
        ) : (
          <Button type="button" variant="destructive" size="sm" onClick={() => void handleDelete()}>
            <Trash2Icon className="size-4" />
            Remove endpoint
          </Button>
        )}
        <Button type="button" size="sm" onClick={() => void handleSave()} disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </Button>
      </div>
    </FieldGroup>
  )
}

function EndpointRow({ endpoint, onClick }: { endpoint: EndpointConfig; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between rounded-lg border p-4 text-left transition-colors hover:bg-muted/50"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="font-medium">{endpoint.name || "Untitled endpoint"}</span>
          {endpoint.isDefault && (
            <Badge variant="secondary" className="gap-1">
              <StarIcon className="size-3" />
              Default
            </Badge>
          )}
        </div>
        <span className="text-sm text-muted-foreground">{endpoint.baseUrl || "No base URL set"}</span>
        {endpoint.defaultModel && (
          <span className="text-xs text-muted-foreground">{endpoint.defaultModel}</span>
        )}
      </div>
      <ChevronRightIcon className="size-4 text-muted-foreground" />
    </button>
  )
}

export function EndpointForm({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const endpoints = useLiveQuery(() => db.endpointConfigs.toArray(), [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [newEndpoint, setNewEndpoint] = useState<EndpointConfig | null>(null)

  const editing = newEndpoint ?? endpoints?.find((e) => e.id === selectedId) ?? null

  useEffect(() => {
    if (!editing) {
      onDirtyChange?.(false)
    }
  }, [editing, onDirtyChange])

  const handleAdd = () => {
    const created = emptyEndpoint()
    created.isDefault = (endpoints?.length ?? 0) === 0
    setNewEndpoint(created)
  }

  const handleDone = () => {
    setSelectedId(null)
    setNewEndpoint(null)
  }

  if (editing) {
    return (
      <EndpointEditor
        endpoint={editing}
        isNew={!!newEndpoint}
        onDone={handleDone}
        onDirtyChange={onDirtyChange}
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {(endpoints ?? []).map((endpoint) => (
        <EndpointRow key={endpoint.id} endpoint={endpoint} onClick={() => setSelectedId(endpoint.id)} />
      ))}
      {(endpoints ?? []).length === 0 && (
        <p className="text-sm text-muted-foreground">No endpoints configured yet.</p>
      )}
      <Button type="button" variant="outline" onClick={handleAdd} className="w-fit">
        Add endpoint
      </Button>
    </div>
  )
}
