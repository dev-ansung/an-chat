import { toast } from "sonner"
import { CopyIcon, DownloadIcon, FileTextIcon, ImageIcon } from "lucide-react"

import type { MessageContentPart } from "@/lib/db/schema"
import { useResolvedAttachment } from "@/hooks/use-resolved-attachment"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface AttachmentPreviewDialogProps {
  attachment: MessageContentPart | null
  onClose: () => void
}

export function AttachmentPreviewDialog({
  attachment,
  onClose,
}: AttachmentPreviewDialogProps) {
  const blobId = attachment && attachment.type !== "text" ? attachment.blobId : ""
  const blob = useResolvedAttachment(blobId)

  if (!attachment || attachment.type === "text") {
    return (
      <Dialog open={false} onOpenChange={() => {}}>
        <DialogContent className="hidden" />
      </Dialog>
    )
  }

  const data = blob?.data ?? ""

  const handleCopyText = async () => {
    if (attachment.type === "file") {
      try {
        await navigator.clipboard.writeText(data)
        toast.success("File content copied to clipboard")
      } catch {
        toast.error("Failed to copy file content")
      }
    }
  }

  const handleDownload = () => {
    if (attachment.type === "file") {
      const fileBlob = new Blob([data], { type: attachment.mimeType || "text/plain" })
      const url = URL.createObjectURL(fileBlob)
      const a = document.createElement("a")
      a.href = url
      a.download = attachment.name || "attachment.txt"
      a.click()
      URL.revokeObjectURL(url)
    } else if (attachment.type === "image") {
      const a = document.createElement("a")
      a.href = `data:${attachment.mimeType};base64,${data}`
      const ext = attachment.mimeType.split("/")[1] || "png"
      a.download = `attachment-image.${ext}`
      a.click()
    }
  }

  const isImage = attachment.type === "image"
  const isFile = attachment.type === "file"

  return (
    <Dialog open={attachment !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={isImage ? "sm:max-w-3xl" : "sm:max-w-2xl"}>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {isImage ? <ImageIcon className="size-4" /> : <FileTextIcon className="size-4" />}
            </div>
            <DialogTitle>
              {isFile ? attachment.name : "Image Preview"}
            </DialogTitle>
          </div>
          <DialogDescription>
            {isImage
              ? `${attachment.mimeType} ${attachment.width && attachment.height ? `(${attachment.width}×${attachment.height}px)` : ""}`
              : `${data.split("\n").length} lines · ${attachment.mimeType || "text/plain"}`}
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          {isImage && (
            <div className="flex max-h-[65vh] items-center justify-center overflow-hidden rounded-xl bg-muted/30 p-2">
              <img
                src={`data:${attachment.mimeType};base64,${data}`}
                alt="Attachment preview"
                className="max-h-[60vh] w-auto max-w-full rounded-lg object-contain shadow-sm"
              />
            </div>
          )}

          {isFile && (
            <div className="relative rounded-lg border bg-muted/40 font-mono text-xs">
              <pre className="max-h-[60vh] overflow-auto p-4 whitespace-pre-wrap break-words">
                {data}
              </pre>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-end">
          {isFile && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyText()}
              className="gap-1.5"
            >
              <CopyIcon className="size-3.5" />
              Copy Content
            </Button>
          )}
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleDownload}
            className="gap-1.5"
          >
            <DownloadIcon className="size-3.5" />
            Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
