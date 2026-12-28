let current: HTMLAudioElement | null = null

export function stopPreviewSound(): void {
  if (!current) return
  current.pause()
  current.removeAttribute('src')
  current.load()
  current = null
}

export async function playPreviewSound(url: string, volumePercent: number): Promise<void> {
  stopPreviewSound()
  const audio = new Audio(url)
  audio.volume = Math.max(0, Math.min(1, volumePercent / 100))
  current = audio
  try {
    await audio.play()
  } catch {
    if (current === audio) stopPreviewSound()
  }
}
