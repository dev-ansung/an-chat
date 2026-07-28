import type { Page } from "@playwright/test"

export interface SeedMessage {
  id: string
  conversationId: string
  parentId: string | null
  role: "system" | "user" | "assistant"
  content: Array<
    | { type: "text"; text: string }
    | { type: "image"; mimeType: string; base64: string; width: number; height: number }
  >
  createdAt: number
  status: "complete" | "streaming" | "error" | "aborted"
  finishReason: "stop" | "length" | "content_filter" | "aborted" | null
  model: string | null
  retryCount: number
  deletedAt: number | null
}

export interface SeedConversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  activeLeafId: string | null
  endpointConfigId: string | null
  retryFilterId: string | null
}

export interface SeedData {
  conversations: SeedConversation[]
  messages: SeedMessage[]
}

export async function seedDatabase(page: Page, data: SeedData): Promise<void> {
  await page.evaluate(async (seed) => {
    const req = indexedDB.open("an-chat")
    await new Promise<void>((resolve, reject) => {
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains("conversations")) {
          db.createObjectStore("conversations", { keyPath: "id" })
        }
        if (!db.objectStoreNames.contains("messages")) {
          const store = db.createObjectStore("messages", { keyPath: "id" })
          store.createIndex("conversationId", "conversationId")
          store.createIndex("parentId", "parentId")
          store.createIndex("[conversationId+parentId]", ["conversationId", "parentId"])
          store.createIndex("deletedAt", "deletedAt")
        }
        if (!db.objectStoreNames.contains("endpointConfigs")) {
          const store = db.createObjectStore("endpointConfigs", { keyPath: "id" })
          store.createIndex("isDefault", "isDefault")
        }
        if (!db.objectStoreNames.contains("retryFilterConfigs")) {
          const store = db.createObjectStore("retryFilterConfigs", { keyPath: "id" })
          store.createIndex("isDefault", "isDefault")
        }
      }
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })

    const db = req.result
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["conversations", "messages"], "readwrite")
      const conversationsStore = tx.objectStore("conversations")
      const messagesStore = tx.objectStore("messages")

      conversationsStore.clear()
      messagesStore.clear()

      for (const conversation of seed.conversations) {
        conversationsStore.put(conversation)
      }
      for (const message of seed.messages) {
        messagesStore.put(message)
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })

    db.close()
  }, data)
}

export function makeTextMessage(overrides: Partial<SeedMessage> & Pick<SeedMessage, "id" | "conversationId" | "parentId" | "role"> & { text: string }): SeedMessage {
  const { text, ...rest } = overrides
  return {
    createdAt: Date.now(),
    status: "complete",
    finishReason: rest.role === "assistant" ? "stop" : null,
    model: rest.role === "assistant" ? "qwen/qwen3.5-4b" : null,
    retryCount: 0,
    deletedAt: null,
    ...rest,
    content: [{ type: "text", text }],
  }
}
