import { useNavigate } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { PlusIcon, MessageSquareIcon } from "lucide-react"

import { db } from "@/lib/db/schema"
import { createConversation } from "@/lib/db/conversations"
import { Button } from "@/components/ui/button"

export default function Home() {
  const conversations = useLiveQuery(
    () => db.conversations.orderBy("updatedAt").reverse().toArray(),
    []
  )
  const navigate = useNavigate()

  const handleNewChat = async () => {
    const newConv = await createConversation()
    navigate(`/c/${newConv.id}`)
  }

  if (conversations === undefined) {
    return (
      <div className="flex h-svh items-center justify-center text-sm text-muted-foreground">
        Loading...
      </div>
    )
  }

  return (
    <div className="flex h-svh flex-col items-center justify-center p-6 text-center">
      <div className="mx-auto flex max-w-md flex-col items-center gap-4">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <MessageSquareIcon className="size-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">an-chat</h1>
          <p className="text-sm text-muted-foreground">
            Local-first chat interface for your LLM endpoints.
          </p>
        </div>
        <Button onClick={() => void handleNewChat()} className="mt-2 gap-2">
          <PlusIcon className="size-4" />
          New chat
        </Button>
      </div>
    </div>
  )
}
