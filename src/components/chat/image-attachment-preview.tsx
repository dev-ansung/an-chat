import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
import type { PendingImageAttachment } from "@/components/chat/attachment-types"

function formatBytes(n: number) {
  return n > 1_000_000 ? `${(n / 1_000_000).toFixed(2)} MB` : `${Math.round(n / 1000)} KB`
}

interface ImageAttachmentPreviewProps {
  attachment: PendingImageAttachment | null
  onClose: () => void
  onChange: (id: string, changes: { maxDimension?: number; quality?: number }) => void
}

export function ImageAttachmentPreview({ attachment, onClose, onChange }: ImageAttachmentPreviewProps) {
  return (
    <Dialog open={attachment !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>File Preview</DialogTitle>
        </DialogHeader>

        {attachment && (
          <div className="grid gap-6 sm:grid-cols-[1fr_auto]">
            <div className="space-y-5">
              <div>
                <div className="mb-1 text-sm font-medium">{attachment.name}</div>
                <div className="text-xs text-muted-foreground">
                  {formatBytes(attachment.originalFile.size)} original &rarr;{" "}
                  {attachment.compressing
                    ? "compressing..."
                    : attachment.compressedFile != null
                      ? formatBytes(attachment.compressedFile.size)
                      : "..."}{" "}
                  compressed
                </div>
              </div>

              <Field>
                <FieldLabel htmlFor="max-dimension">Max dimension: {attachment.maxDimension}px</FieldLabel>
                <Slider
                  id="max-dimension"
                  value={[attachment.maxDimension]}
                  onValueChange={(v) => {
                    const next = Array.isArray(v) ? v[0] : v
                    onChange(attachment.id, { maxDimension: next })
                  }}
                  min={256}
                  max={4032}
                  step={16}
                />
                <FieldDescription>
                  Images are downscaled to fit within this size before sending. Most vision models cap
                  useful detail around 1568px.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="quality">Quality: {attachment.quality}%</FieldLabel>
                <Slider
                  id="quality"
                  value={[attachment.quality]}
                  onValueChange={(v) => {
                    const next = Array.isArray(v) ? v[0] : v
                    onChange(attachment.id, { quality: next })
                  }}
                  min={10}
                  max={100}
                  step={5}
                />
                <FieldDescription>
                  Lower quality reduces file size (and tokens sent) at the cost of visual fidelity.
                </FieldDescription>
              </Field>

              <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                <span className="text-muted-foreground">Compressed size</span>
                <span className="font-medium">
                  {attachment.compressing
                    ? "compressing..."
                    : attachment.compressedFile != null
                      ? formatBytes(attachment.compressedFile.size)
                      : "..."}
                </span>
              </div>
            </div>

            <div className="flex size-64 items-center justify-center overflow-hidden rounded-2xl bg-muted sm:size-72">
              <img
                src={attachment.compressedPreviewUrl ?? attachment.originalPreviewUrl}
                alt=""
                className="size-full object-cover"
              />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
