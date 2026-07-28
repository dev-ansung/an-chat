import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("browser-image-compression", () => {
  const fn = vi.fn(async (file: File, options: { fileType?: string }) => {
    return new File([file], file.name, { type: options.fileType ?? file.type })
  })
  return {
    default: Object.assign(fn, {
      getDataUrlFromFile: vi.fn(
        async () =>
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
      ),
      loadImage: vi.fn(async () => ({ naturalWidth: 100, naturalHeight: 50 })),
    }),
  }
})

import imageCompression from "browser-image-compression"
import { compressImage, fileToBase64 } from "@/lib/image/compress"

function makeImageFile(name = "test.png", type = "image/png") {
  return new File([new Uint8Array([1, 2, 3, 4])], name, { type })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("compressImage", () => {
  it("rejects non-image files", async () => {
    const textFile = new File(["hello"], "notes.txt", { type: "text/plain" })
    await expect(compressImage(textFile, { maxWidthOrHeight: 1568, quality: 0.8 })).rejects.toThrow(
      /not an image/
    )
  })

  it("passes maxWidthOrHeight and quality through to the underlying compressor", async () => {
    const file = makeImageFile()
    await compressImage(file, { maxWidthOrHeight: 1024, quality: 0.5 })

    expect(imageCompression).toHaveBeenCalledWith(
      file,
      expect.objectContaining({
        maxWidthOrHeight: 1024,
        initialQuality: 0.5,
        useWebWorker: true,
      })
    )
  })

  it("defaults to JPEG output for non-PNG sources", async () => {
    const file = makeImageFile("photo.jpg", "image/jpeg")
    await compressImage(file, { maxWidthOrHeight: 1568, quality: 0.8 })

    expect(imageCompression).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ fileType: "image/jpeg" })
    )
  })

  it("preserves PNG output for PNG sources", async () => {
    const file = makeImageFile("graphic.png", "image/png")
    await compressImage(file, { maxWidthOrHeight: 1568, quality: 0.8 })

    expect(imageCompression).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ fileType: "image/png" })
    )
  })

  it("respects an explicit fileType override", async () => {
    const file = makeImageFile("photo.png", "image/png")
    await compressImage(file, { maxWidthOrHeight: 1568, quality: 0.8, fileType: "image/jpeg" })

    expect(imageCompression).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ fileType: "image/jpeg" })
    )
  })

  it("returns the compressed file with its dimensions", async () => {
    const file = makeImageFile()
    const result = await compressImage(file, { maxWidthOrHeight: 1568, quality: 0.8 })

    expect(result.file).toBeInstanceOf(File)
    expect(result.width).toBe(100)
    expect(result.height).toBe(50)
  })
})

describe("fileToBase64", () => {
  it("strips the data URL prefix", async () => {
    const file = makeImageFile()
    const base64 = await fileToBase64(file)

    expect(base64.startsWith("data:")).toBe(false)
    expect(base64).toBe(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    )
  })
})
