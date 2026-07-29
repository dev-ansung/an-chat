import { nanoid } from "nanoid"
import type { EntityTable } from "dexie"

import type { AttachmentBlob, MessageContentPart } from "@/lib/db/schema"

export type PendingContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string; width: number; height: number }
  | { type: "file"; name: string; mimeType: string; text: string }

interface BlobDb {
  attachmentBlobs: EntityTable<AttachmentBlob, "id">
}

export async function materializeContent(
  db: BlobDb,
  parts: PendingContentPart[]
): Promise<MessageContentPart[]> {
  const result: MessageContentPart[] = []
  for (const part of parts) {
    if (part.type === "image") {
      const blobId = nanoid()
      await db.attachmentBlobs.add({
        id: blobId,
        kind: "image",
        mimeType: part.mimeType,
        data: part.base64,
        refCount: 1,
      })
      result.push({ type: "image", blobId, mimeType: part.mimeType, width: part.width, height: part.height })
    } else if (part.type === "file") {
      const blobId = nanoid()
      await db.attachmentBlobs.add({
        id: blobId,
        kind: "file",
        mimeType: part.mimeType,
        data: part.text,
        refCount: 1,
      })
      result.push({ type: "file", blobId, name: part.name, mimeType: part.mimeType })
    } else {
      result.push(part)
    }
  }
  return result
}

function blobIdsOf(parts: MessageContentPart[]): string[] {
  return parts.flatMap((part) => (part.type === "image" || part.type === "file" ? [part.blobId] : []))
}

export async function incrementBlobRefs(db: BlobDb, parts: MessageContentPart[]): Promise<void> {
  for (const blobId of blobIdsOf(parts)) {
    const blob = await db.attachmentBlobs.get(blobId)
    if (blob) {
      await db.attachmentBlobs.update(blobId, { refCount: blob.refCount + 1 })
    }
  }
}

export async function decrementBlobRefsAndMaybeDelete(db: BlobDb, parts: MessageContentPart[]): Promise<void> {
  for (const blobId of blobIdsOf(parts)) {
    const blob = await db.attachmentBlobs.get(blobId)
    if (!blob) {
      continue
    }
    if (blob.refCount <= 1) {
      await db.attachmentBlobs.delete(blobId)
    } else {
      await db.attachmentBlobs.update(blobId, { refCount: blob.refCount - 1 })
    }
  }
}
