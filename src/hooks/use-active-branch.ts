import { useLiveQuery } from "dexie-react-hooks"

import { getPathToLeaf, getSiblings } from "@/lib/db/messages"
import type { Message } from "@/lib/db/schema"

export interface BranchMessage {
  message: Message
  siblingIndex: number
  siblingTotal: number
}

export function useActiveBranch(activeLeafId: string | null | undefined): BranchMessage[] {
  const result = useLiveQuery(
    async () => {
      const path = await getPathToLeaf(activeLeafId ?? null)
      const withSiblingInfo: BranchMessage[] = await Promise.all(
        path.map(async (message) => {
          const siblings = await getSiblings(message.id)
          const siblingIndex = siblings.findIndex((s) => s.id === message.id)
          return {
            message,
            siblingIndex: siblingIndex >= 0 ? siblingIndex + 1 : 1,
            siblingTotal: siblings.length,
          }
        })
      )
      return withSiblingInfo
    },
    [activeLeafId],
    []
  )

  return result ?? []
}
