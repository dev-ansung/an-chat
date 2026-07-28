import { db } from "@/lib/db/schema"
import type { EndpointConfig, RetryFilterConfig } from "@/lib/db/schema"

export async function listEndpointConfigs(): Promise<EndpointConfig[]> {
  return db.endpointConfigs.toArray()
}

export async function getDefaultEndpointConfig(): Promise<EndpointConfig | undefined> {
  return db.endpointConfigs.filter((config) => config.isDefault).first()
}

export async function saveEndpointConfig(config: EndpointConfig): Promise<void> {
  await db.transaction("rw", db.endpointConfigs, async () => {
    if (config.isDefault) {
      const others = await db.endpointConfigs.where("id").notEqual(config.id).toArray()
      await Promise.all(
        others
          .filter((other) => other.isDefault)
          .map((other) => db.endpointConfigs.update(other.id, { isDefault: false }))
      )
    }
    await db.endpointConfigs.put(config)
  })
}

export async function deleteEndpointConfig(id: string): Promise<void> {
  await db.endpointConfigs.delete(id)
}

export async function listRetryFilterConfigs(): Promise<RetryFilterConfig[]> {
  return db.retryFilterConfigs.toArray()
}

export async function getDefaultRetryFilterConfig(): Promise<RetryFilterConfig | undefined> {
  return db.retryFilterConfigs.filter((config) => config.isDefault).first()
}

export async function saveRetryFilterConfig(config: RetryFilterConfig): Promise<void> {
  await db.transaction("rw", db.retryFilterConfigs, async () => {
    if (config.isDefault) {
      const others = await db.retryFilterConfigs.where("id").notEqual(config.id).toArray()
      await Promise.all(
        others
          .filter((other) => other.isDefault)
          .map((other) => db.retryFilterConfigs.update(other.id, { isDefault: false }))
      )
    }
    await db.retryFilterConfigs.put(config)
  })
}
