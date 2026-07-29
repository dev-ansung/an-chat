import { useEffect, useRef, useState } from "react"
import { nanoid } from "nanoid"

import { compressImage } from "@/lib/image/compress"
import { useGenerationDefaultsStore } from "@/store/generation-defaults-store"
import type { PendingAttachment, PendingImageAttachment } from "@/components/chat/attachment-types"

export function useComposerAttachments() {
  const [attachments, setAttachments] = useState<PendingAttachment[]>([])
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null)
  const generationDefaults = useGenerationDefaultsStore()

  const attachmentsRef = useRef(attachments)
  useEffect(() => {
    attachmentsRef.current = attachments
  }, [attachments])

  useEffect(() => {
    return () => {
      attachmentsRef.current.forEach((a) => {
        if (a.kind === "image") {
          if (a.originalPreviewUrl) URL.revokeObjectURL(a.originalPreviewUrl)
          if (a.compressedPreviewUrl) URL.revokeObjectURL(a.compressedPreviewUrl)
        }
      })
    }
  }, [])

  const addImages = (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"))
    const newAttachments: PendingAttachment[] = imageFiles.map((file) => ({
      kind: "image",
      id: nanoid(),
      name: file.name,
      originalFile: file,
      originalPreviewUrl: URL.createObjectURL(file),
      compressedFile: null,
      compressedPreviewUrl: null,
      compressing: false,
      maxDimension: generationDefaults.imageMaxDimension,
      quality: generationDefaults.imageQuality,
    }))
    if (newAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...newAttachments])
    }
  }

  const addTextFiles = async (files: FileList | File[]) => {
    const newAttachments = await Promise.all(
      Array.from(files).map(async (file) => ({
        kind: "file" as const,
        id: nanoid(),
        name: file.name,
        mimeType: file.type || "text/plain",
        text: await file.text(),
      }))
    )
    if (newAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...newAttachments])
    }
  }

  const addFiles = (files: FileList | File[]) => {
    const all = Array.from(files)
    const imageFiles = all.filter((f) => f.type.startsWith("image/"))
    const textFiles = all.filter((f) => !f.type.startsWith("image/"))
    if (imageFiles.length > 0) {
      addImages(imageFiles)
    }
    if (textFiles.length > 0) {
      void addTextFiles(textFiles)
    }
  }

  const updateImageAttachment = (id: string, patch: Partial<PendingImageAttachment>) => {
    setAttachments((prev) =>
      prev.map((a) => (a.id === id && a.kind === "image" ? { ...a, ...patch } : a))
    )
  }

  const removeAttachment = (id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id)
      if (target && target.kind === "image") {
        if (target.originalPreviewUrl) URL.revokeObjectURL(target.originalPreviewUrl)
        if (target.compressedPreviewUrl) URL.revokeObjectURL(target.compressedPreviewUrl)
      }
      return prev.filter((a) => a.id !== id)
    })
    if (previewAttachmentId === id) {
      setPreviewAttachmentId(null)
    }
  }

  const clearAttachments = () => {
    attachments.forEach((a) => {
      if (a.kind === "image") {
        if (a.originalPreviewUrl) URL.revokeObjectURL(a.originalPreviewUrl)
        if (a.compressedPreviewUrl) URL.revokeObjectURL(a.compressedPreviewUrl)
      }
    })
    setAttachments([])
    setPreviewAttachmentId(null)
  }

  const imageAttachments = attachments.filter((a): a is PendingImageAttachment => a.kind === "image")

  useEffect(() => {
    const timeouts = imageAttachments.map((a) => {
      return setTimeout(async () => {
        updateImageAttachment(a.id, { compressing: true })
        try {
          const result = await compressImage(a.originalFile, {
            maxWidthOrHeight: a.maxDimension,
            quality: a.quality / 100,
          })
          setAttachments((prev) =>
            prev.map((cur) => {
              if (cur.id !== a.id || cur.kind !== "image") return cur
              if (cur.compressedPreviewUrl) URL.revokeObjectURL(cur.compressedPreviewUrl)
              return {
                ...cur,
                compressedFile: result.file,
                compressedPreviewUrl: URL.createObjectURL(result.file),
                compressing: false,
              }
            })
          )
        } catch {
          updateImageAttachment(a.id, { compressing: false })
        }
      }, 200)
    })
    return () => timeouts.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageAttachments.map((a) => `${a.id}:${a.maxDimension}:${a.quality}`).join(",")])

  return {
    attachments,
    imageAttachments,
    previewAttachmentId,
    setPreviewAttachmentId,
    addImages,
    addTextFiles,
    addFiles,
    updateImageAttachment,
    removeAttachment,
    clearAttachments,
  }
}
