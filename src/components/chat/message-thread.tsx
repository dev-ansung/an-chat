import {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
} from "@/components/ui/message-scroller"
import { MessageRow } from "@/components/chat/message-row"
import type { BranchMessage } from "@/hooks/use-active-branch"

import type { MessageContentPart } from "@/lib/db/schema"

interface MessageThreadProps {
  branch: BranchMessage[]
  editingId: string | null
  onStartEdit: (messageId: string) => void
  onSaveEdit: (messageId: string, text: string) => void
  onDiscardEdit: () => void
  onDelete: (messageId: string) => void
  onRegenerate: (messageId: string) => void
  onContinue: (messageId: string) => void
  onExport?: (messageId: string) => void
  onBranch?: (messageId: string) => void
  onPrevBranch: (messageId: string) => void
  onNextBranch: (messageId: string) => void
  onOpenSystemPrompt?: () => void
  onPreviewAttachment?: (part: MessageContentPart) => void
}

export function MessageThread({
  branch,
  editingId,
  onStartEdit,
  onSaveEdit,
  onDiscardEdit,
  onDelete,
  onRegenerate,
  onContinue,
  onExport,
  onBranch,
  onPrevBranch,
  onNextBranch,
  onOpenSystemPrompt,
  onPreviewAttachment,
}: MessageThreadProps) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="flex-1">
        <MessageScrollerViewport>
          <MessageScrollerContent className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
            {branch.map(({ message, siblingIndex, siblingTotal }, index) => (
              <MessageScrollerItem
                key={message.id}
                messageId={message.id}
                scrollAnchor={index === branch.length - 1 || message.status === "streaming"}
              >
                <MessageRow
                  message={message}
                  isEditing={editingId === message.id}
                  onStartEdit={onStartEdit}
                  onSaveEdit={onSaveEdit}
                  onDiscardEdit={onDiscardEdit}
                  onDelete={index === branch.length - 1 ? onDelete : undefined}
                  onRegenerate={message.role === "assistant" ? onRegenerate : undefined}
                  onContinue={message.role === "assistant" ? onContinue : undefined}
                  onExport={onExport}
                  onBranch={onBranch}
                  siblingIndex={siblingIndex}
                  siblingTotal={siblingTotal}
                  onPrevBranch={onPrevBranch}
                  onNextBranch={onNextBranch}
                  onOpenSystemPrompt={onOpenSystemPrompt}
                  onPreviewAttachment={onPreviewAttachment}
                />
              </MessageScrollerItem>
            ))}
          </MessageScrollerContent>
        </MessageScrollerViewport>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}
