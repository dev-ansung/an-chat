import { useLiveQuery } from "dexie-react-hooks"

import { db } from "@/lib/db/schema"

export function useConversation(conversationId: string | undefined) {
  return useLiveQuery(
    () => (conversationId ? db.conversations.get(conversationId) : undefined),
    [conversationId]
  )
}
