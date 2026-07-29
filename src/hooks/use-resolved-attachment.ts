import { useLiveQuery } from "dexie-react-hooks"

import { db } from "@/lib/db/schema"
import type { AttachmentBlob } from "@/lib/db/schema"

export function useResolvedAttachment(blobId: string): AttachmentBlob | undefined {
  return useLiveQuery(() => db.attachmentBlobs.get(blobId), [blobId])
}
