import { nanoid } from "nanoid"

import { db } from "@/lib/db/schema"
import type { Message, MessageContentPart, MessageRole, MessageStatus, FinishReason } from "@/lib/db/schema"

export async function appendMessage(
  conversationId: string,
  parentId: string | null,
  role: MessageRole,
  content: MessageContentPart[],
  options?: {
    status?: MessageStatus
    finishReason?: FinishReason
    model?: string | null
  }
): Promise<Message> {
  const message: Message = {
    id: nanoid(),
    conversationId,
    parentId,
    role,
    content,
    createdAt: Date.now(),
    status: options?.status ?? "complete",
    finishReason: options?.finishReason ?? null,
    model: options?.model ?? null,
    retryCount: 0,
    deletedAt: null,
  }
  await db.messages.add(message)
  return message
}

export async function getPathToLeaf(leafId: string | null): Promise<Message[]> {
  if (!leafId) {
    return []
  }

  const path: Message[] = []
  let currentId: string | null = leafId

  while (currentId) {
    const message: Message | undefined = await db.messages.get(currentId)
    if (!message || message.deletedAt) {
      break
    }
    path.unshift(message)
    currentId = message.parentId
  }

  return path
}

async function getChildren(conversationId: string, parentId: string | null): Promise<Message[]> {
  const children =
    parentId === null
      ? await db.messages
          .where("conversationId")
          .equals(conversationId)
          .filter((m) => m.parentId === null)
          .toArray()
      : await db.messages
          .where("[conversationId+parentId]")
          .equals([conversationId, parentId])
          .toArray()

  return children.filter((m) => !m.deletedAt).sort((a, b) => a.createdAt - b.createdAt)
}

export async function getSiblings(messageId: string): Promise<Message[]> {
  const message = await db.messages.get(messageId)
  if (!message) {
    return []
  }
  return getChildren(message.conversationId, message.parentId)
}

export async function findDeepestLeaf(conversationId: string, fromId: string): Promise<string> {
  let currentId = fromId
  while (true) {
    const children = await getChildren(conversationId, currentId)
    if (children.length === 0) {
      return currentId
    }
    currentId = children[children.length - 1].id
  }
}

export async function editMessage(messageId: string, content: MessageContentPart[]): Promise<Message> {
  const original = await db.messages.get(messageId)
  if (!original) {
    throw new Error(`Message ${messageId} not found`)
  }

  const sibling: Message = {
    id: nanoid(),
    conversationId: original.conversationId,
    parentId: original.parentId,
    role: original.role,
    content,
    createdAt: Date.now(),
    status: "complete",
    finishReason: null,
    model: original.role === "assistant" ? original.model : null,
    retryCount: 0,
    deletedAt: null,
  }

  await db.transaction("rw", db.messages, db.conversations, async () => {
    await db.messages.add(sibling)
    await db.conversations.update(original.conversationId, {
      activeLeafId: sibling.id,
      updatedAt: Date.now(),
    })
  })

  return sibling
}

export async function regenerateMessage(messageId: string): Promise<Message> {
  const original = await db.messages.get(messageId)
  if (!original) {
    throw new Error(`Message ${messageId} not found`)
  }
  if (original.role !== "assistant") {
    throw new Error("Only assistant messages can be regenerated")
  }

  const sibling: Message = {
    id: nanoid(),
    conversationId: original.conversationId,
    parentId: original.parentId,
    role: "assistant",
    content: [{ type: "text", text: "" }],
    createdAt: Date.now(),
    status: "streaming",
    finishReason: null,
    model: original.model,
    retryCount: 0,
    deletedAt: null,
  }

  await db.transaction("rw", db.messages, db.conversations, async () => {
    await db.messages.add(sibling)
    await db.conversations.update(original.conversationId, {
      activeLeafId: sibling.id,
      updatedAt: Date.now(),
    })
  })

  return sibling
}

async function collectDescendantIds(conversationId: string, rootId: string): Promise<string[]> {
  const all = await db.messages.where("conversationId").equals(conversationId).toArray()
  const byParent = new Map<string, Message[]>()
  for (const m of all) {
    const key = m.parentId ?? "__root__"
    const list = byParent.get(key) ?? []
    list.push(m)
    byParent.set(key, list)
  }

  const result: string[] = []
  const stack = [rootId]
  while (stack.length > 0) {
    const current = stack.pop()!
    result.push(current)
    const children = byParent.get(current) ?? []
    for (const child of children) {
      stack.push(child.id)
    }
  }
  return result
}

export async function deleteMessageAndDescendants(messageId: string): Promise<void> {
  const target = await db.messages.get(messageId)
  if (!target) {
    return
  }

  const idsToDelete = await collectDescendantIds(target.conversationId, messageId)
  const deletedAt = Date.now()

  await db.transaction("rw", db.messages, db.conversations, async () => {
    await Promise.all(idsToDelete.map((id) => db.messages.update(id, { deletedAt })))

    const conversation = await db.conversations.get(target.conversationId)
    if (conversation?.activeLeafId && idsToDelete.includes(conversation.activeLeafId)) {
      let newActiveLeafId: string | null = null

      if (target.parentId) {
        const survivingSiblings = await getChildren(target.conversationId, target.parentId)
        if (survivingSiblings.length > 0) {
          const lastSibling = survivingSiblings[survivingSiblings.length - 1]
          newActiveLeafId = await findDeepestLeaf(target.conversationId, lastSibling.id)
        } else {
          newActiveLeafId = target.parentId
        }
      }

      await db.conversations.update(target.conversationId, {
        activeLeafId: newActiveLeafId,
        updatedAt: Date.now(),
      })
    }
  })
}

export async function restoreDeletedSubtree(messageId: string): Promise<void> {
  const target = await db.messages.get(messageId)
  if (!target) {
    return
  }

  const idsToRestore = await (async () => {
    const all = await db.messages.where("conversationId").equals(target.conversationId).toArray()
    const byParent = new Map<string, Message[]>()
    for (const m of all) {
      const key = m.parentId ?? "__root__"
      const list = byParent.get(key) ?? []
      list.push(m)
      byParent.set(key, list)
    }
    const result: string[] = []
    const stack = [messageId]
    while (stack.length > 0) {
      const current = stack.pop()!
      const message = all.find((m) => m.id === current)
      if (message?.deletedAt) {
        result.push(current)
      }
      const children = byParent.get(current) ?? []
      for (const child of children) {
        stack.push(child.id)
      }
    }
    return result
  })()

  if (idsToRestore.length === 0) {
    return
  }

  await db.transaction("rw", db.messages, db.conversations, async () => {
    await Promise.all(idsToRestore.map((id) => db.messages.update(id, { deletedAt: null })))

    const conversation = await db.conversations.get(target.conversationId)
    if (conversation && !conversation.activeLeafId) {
      const newActiveLeafId = await findDeepestLeaf(target.conversationId, messageId)
      await db.conversations.update(target.conversationId, {
        activeLeafId: newActiveLeafId,
        updatedAt: Date.now(),
      })
    }
  })
}

export async function setActiveLeaf(conversationId: string, messageId: string): Promise<void> {
  await db.conversations.update(conversationId, {
    activeLeafId: messageId,
    updatedAt: Date.now(),
  })
}

export async function updateMessage(messageId: string, changes: Partial<Message>): Promise<void> {
  await db.messages.update(messageId, changes)
}
