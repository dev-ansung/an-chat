export interface PendingAttachment {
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
