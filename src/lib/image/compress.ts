import imageCompression from "browser-image-compression"

export interface CompressImageOptions {
  maxWidthOrHeight: number
  quality: number
  fileType?: string
}

export interface CompressedImageResult {
  file: File
  width: number
  height: number
}

function preferredFileType(originalType: string): string {
  if (originalType === "image/png") {
    return "image/png"
  }
  return "image/jpeg"
}

export async function compressImage(
  file: File,
  options: CompressImageOptions
): Promise<CompressedImageResult> {
  if (!file.type.startsWith("image/")) {
    throw new Error(`File "${file.name}" is not an image`)
  }

  const compressed = await imageCompression(file, {
    maxWidthOrHeight: options.maxWidthOrHeight,
    initialQuality: options.quality,
    useWebWorker: true,
    fileType: options.fileType ?? preferredFileType(file.type),
  })

  const dataUrl = await imageCompression.getDataUrlFromFile(compressed)
  const image = await imageCompression.loadImage(dataUrl)

  return { file: compressed, width: image.naturalWidth, height: image.naturalHeight }
}

export async function fileToBase64(file: File): Promise<string> {
  const dataUrl = await imageCompression.getDataUrlFromFile(file)
  const commaIndex = dataUrl.indexOf(",")
  return commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl
}
