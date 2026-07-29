import { nanoid } from "nanoid"

import { db } from "@/lib/db/schema"
import type { Conversation, Message } from "@/lib/db/schema"
import { getPathToLeaf } from "@/lib/db/messages"
import { decrementBlobRefsAndMaybeDelete, incrementBlobRefs } from "@/lib/db/blobs"

export async function createConversation(title = "New chat"): Promise<Conversation> {
  const now = Date.now()
  const conversation: Conversation = {
    id: nanoid(),
    title,
    createdAt: now,
    updatedAt: now,
    activeLeafId: null,
    endpointConfigId: null,
    retryFilterId: null,
  }
  await db.conversations.add(conversation)
  return conversation
}

export async function listConversations(): Promise<Conversation[]> {
  return db.conversations.orderBy("updatedAt").reverse().toArray()
}

export async function getConversation(id: string): Promise<Conversation | undefined> {
  return db.conversations.get(id)
}

export async function updateConversation(id: string, changes: Partial<Conversation>): Promise<void> {
  await db.conversations.update(id, { ...changes, updatedAt: Date.now() })
}

export async function renameConversation(id: string, title: string): Promise<void> {
  await updateConversation(id, { title })
}

export async function duplicateConversation(id: string): Promise<Conversation> {
  const source = await db.conversations.get(id)
  if (!source) {
    throw new Error(`Conversation ${id} not found`)
  }

  const sourceMessages = await db.messages.where("conversationId").equals(id).toArray()

  const now = Date.now()
  const newConversationId = nanoid()
  const idMap = new Map<string, string>()

  for (const message of sourceMessages) {
    idMap.set(message.id, nanoid())
  }

  const newMessages: Message[] = sourceMessages.map((message) => ({
    ...message,
    id: idMap.get(message.id)!,
    conversationId: newConversationId,
    parentId: message.parentId ? (idMap.get(message.parentId) ?? null) : null,
  }))

  const newConversation: Conversation = {
    ...source,
    id: newConversationId,
    title: `${source.title} (copy)`,
    createdAt: now,
    updatedAt: now,
    activeLeafId: source.activeLeafId ? (idMap.get(source.activeLeafId) ?? null) : null,
  }

  await db.transaction("rw", db.conversations, db.messages, db.attachmentBlobs, async () => {
    await db.conversations.add(newConversation)
    if (newMessages.length > 0) {
      await db.messages.bulkAdd(newMessages)
      for (const message of newMessages) {
        await incrementBlobRefs(db, message.content)
      }
    }
  })

  return newConversation
}

export async function deleteConversation(id: string): Promise<void> {
  await db.transaction("rw", db.conversations, db.messages, db.attachmentBlobs, async () => {
    const messages = await db.messages.where("conversationId").equals(id).toArray()
    for (const message of messages) {
      await decrementBlobRefsAndMaybeDelete(db, message.content)
    }
    await db.messages.where("conversationId").equals(id).delete()
    await db.conversations.delete(id)
  })
}

export async function forkConversationFromMessage(messageId: string): Promise<Conversation> {
  const ancestorPath = await getPathToLeaf(messageId)
  if (ancestorPath.length === 0) {
    throw new Error(`Message ${messageId} not found`)
  }

  const targetMessage = ancestorPath[ancestorPath.length - 1]
  const source = await db.conversations.get(targetMessage.conversationId)
  if (!source) {
    throw new Error(`Conversation ${targetMessage.conversationId} not found`)
  }

  const now = Date.now()
  const newConversationId = nanoid()
  const idMap = new Map<string, string>()

  for (const message of ancestorPath) {
    idMap.set(message.id, nanoid())
  }

  const newMessages: Message[] = ancestorPath.map((message) => ({
    ...message,
    id: idMap.get(message.id)!,
    conversationId: newConversationId,
    parentId: message.parentId ? (idMap.get(message.parentId) ?? null) : null,
  }))

  const newConversation: Conversation = {
    ...source,
    id: newConversationId,
    title: `${source.title} (branch)`,
    createdAt: now,
    updatedAt: now,
    activeLeafId: idMap.get(messageId) ?? null,
  }

  await db.transaction("rw", db.conversations, db.messages, db.attachmentBlobs, async () => {
    await db.conversations.add(newConversation)
    if (newMessages.length > 0) {
      await db.messages.bulkAdd(newMessages)
      for (const message of newMessages) {
        await incrementBlobRefs(db, message.content)
      }
    }
  })

  return newConversation
}

