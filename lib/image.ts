// Inspect the bytes because the file extension and the browser MIME hint can disagree.
function detectImageType(base64: string) {
  const header = atob(base64.slice(0, 16))
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (header.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return 'image/webp'
  if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) return 'image/gif'
  return null
}

// Skip color tables and length-prefixed sub-blocks so only real image descriptors count.
function isSingleFrameGif(bytes: string): boolean {
  const tableSize = (flags: number) => (flags & 0x80) ? 3 * (2 << (flags & 7)) : 0
  let offset = 13 + tableSize(bytes.charCodeAt(10))
  let found = false
  while (offset < bytes.length) {
    const marker = bytes.charCodeAt(offset++)
    if (marker === 0x3b) return found
    if (marker === 0x2c) {
      if (found) return false
      found = true
      offset += 9 + tableSize(bytes.charCodeAt(offset + 8)) + 1
    } else if (marker === 0x21) {
      offset++ // Extension label
    } else {
      return false
    }
    while (offset < bytes.length) {
      const length = bytes.charCodeAt(offset++)
      if (length === 0) break
      offset += length
    }
  }
  return false
}

export function imageMimeType(base64: string) {
  const mime = detectImageType(base64)
  if (!mime) throw new Error('Unsupported image format')
  return mime
}

export function imageDataUrl(base64: string) {
  return `data:${imageMimeType(base64)};base64,${base64}`
}

export async function prepareImage(dataUrl: string): Promise<string> {
  const base64 = dataUrl.split(',')[1]
  const mime = detectImageType(base64)
  if (mime && (mime !== 'image/gif' || isSingleFrameGif(atob(base64)))) return base64

  // Mistral only accepts single-frame GIFs.
  const image = new Image()
  image.src = dataUrl
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D context unavailable')
  context.drawImage(image, 0, 0)
  const png = canvas.toDataURL('image/png').split(',')[1]
  if (!png) throw new Error('PNG conversion failed')
  return png
}
