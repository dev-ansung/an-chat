export interface PendingImageAttachment {
  kind: "image"
  id: string
  name: string
  originalFile: File
  originalPreviewUrl: string
  compressedFile: File | null
  compressedPreviewUrl: string | null
  compressing: boolean
  maxDimension: number
  quality: number
}

export interface PendingFileAttachment {
  kind: "file"
  id: string
  name: string
  mimeType: string
  text: string
}

export type PendingAttachment = PendingImageAttachment | PendingFileAttachment
