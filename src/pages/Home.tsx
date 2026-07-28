import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"

import { db } from "@/lib/db/schema"
import { createConversation } from "@/lib/db/conversations"

export default function Home() {
  const conversations = useLiveQuery(
    () => db.conversations.orderBy("updatedAt").reverse().toArray(),
    []
  )
  const navigate = useNavigate()

  useEffect(() => {
    if (!conversations) {
      return
    }
    if (conversations.length > 0) {
      navigate(`/c/${conversations[0].id}`, { replace: true })
      return
    }
    void createConversation().then((conversation) => {
      navigate(`/c/${conversation.id}`, { replace: true })
    })
  }, [conversations, navigate])

  return (
    <div className="flex h-svh items-center justify-center text-sm text-muted-foreground">
      Loading...
    </div>
  )
}
