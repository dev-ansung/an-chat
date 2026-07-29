import { useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { useLocation, useNavigate } from "react-router-dom"
import {
  PlusIcon,
  SettingsIcon,
  MoreHorizontalIcon,
  PencilIcon,
  CopyIcon,
  Trash2Icon,
} from "lucide-react"

import { db } from "@/lib/db/schema"
import {
  createConversation,
  deleteConversation,
  duplicateConversation,
  renameConversation,
} from "@/lib/db/conversations"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { SettingsDialog } from "@/components/settings/settings-dialog"

export function ConversationSidebar() {
  const conversations = useLiveQuery(
    () => db.conversations.orderBy("updatedAt").reverse().toArray(),
    []
  )
  const navigate = useNavigate()
  // ConversationSidebar renders as a sibling of <Routes>, not nested inside
  // a matched <Route>, so useParams() here always returns {} - it only
  // works within the route tree that actually matched. Read the id straight
  // out of the path instead, which works anywhere under the router.
  const location = useLocation()
  const conversationId = location.pathname.match(/^\/c\/(.+)$/)?.[1]
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState("")
  const [settingsOpen, setSettingsOpen] = useState(false)

  const handleNewChat = async () => {
    const conversation = await createConversation()
    navigate(`/c/${conversation.id}`)
  }

  const startRename = (id: string, currentTitle: string) => {
    setRenamingId(id)
    setRenameDraft(currentTitle)
  }

  const commitRename = async () => {
    if (renamingId) {
      const title = renameDraft.trim()
      if (title) {
        await renameConversation(renamingId, title)
      }
    }
    setRenamingId(null)
  }

  const handleDuplicate = async (id: string) => {
    const copy = await duplicateConversation(id)
    navigate(`/c/${copy.id}`)
  }

  const handleDelete = async (id: string) => {
    await deleteConversation(id)
    if (conversationId === id) {
      navigate("/")
    }
  }

  return (
    <Sidebar>
      <SidebarHeader className="p-3">
        <Button variant="outline" className="w-full justify-start gap-2" onClick={handleNewChat}>
          <PlusIcon className="size-4" />
          New chat
        </Button>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {(conversations ?? []).map((c) => (
                <SidebarMenuItem key={c.id}>
                  {renamingId === c.id ? (
                    <Input
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          void commitRename()
                        } else if (e.key === "Escape") {
                          e.preventDefault()
                          setRenamingId(null)
                        }
                      }}
                      className="h-8"
                    />
                  ) : (
                    <SidebarMenuButton
                      isActive={c.id === conversationId}
                      onClick={() => navigate(`/c/${c.id}`)}
                    >
                      {c.title}
                    </SidebarMenuButton>
                  )}

                  {renamingId !== c.id && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <SidebarMenuAction showOnHover aria-label={`More options for ${c.title}`}>
                            <MoreHorizontalIcon />
                          </SidebarMenuAction>
                        }
                      />
                      <DropdownMenuContent align="start" side="right">
                        <DropdownMenuItem onClick={() => startRename(c.id, c.title)}>
                          <PencilIcon className="size-4" />
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void handleDuplicate(c.id)}>
                          <CopyIcon className="size-4" />
                          Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => void handleDelete(c.id)}
                        >
                          <Trash2Icon className="size-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="p-3">
        <Button
          variant="ghost"
          className="w-full justify-start gap-2"
          onClick={() => setSettingsOpen(true)}
        >
          <SettingsIcon className="size-4" />
          Settings
        </Button>
      </SidebarFooter>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </Sidebar>
  )
}
