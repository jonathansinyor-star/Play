export type ShareResult = 'shared' | 'copied' | 'failed'

/** Opens the phone's share sheet, or copies the text on a computer. */
export async function shareText(text: string): Promise<ShareResult> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'shared'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
