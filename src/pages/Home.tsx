import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"

import { db } from "@/lib/db/schema"

export default function Home() {
  const conversations = useLiveQuery(
    () => db.conversations.orderBy("updatedAt").reverse().toArray(),
    []
  )
  const navigate = useNavigate()

  useEffect(() => {
    if (conversations && conversations.length > 0) {
      navigate(`/c/${conversations[0].id}`, { replace: true })
    }
  }, [conversations, navigate])

  return (
    <div className="flex h-svh items-center justify-center text-sm text-muted-foreground">
      {conversations === undefined
        ? "Loading..."
        : "No conversation selected. Start a new chat from the sidebar."}
    </div>
  )
}
