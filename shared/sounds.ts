import { BUILTIN_SOUNDS } from './types'
import type { AppData, CustomSound } from './types'

export const FALLBACK_SOUND_ID = 'gentle-chime'

export function isBuiltinSoundId(soundId: string): boolean {
  return BUILTIN_SOUNDS.some((sound) => sound.id === soundId)
}

export function isKnownSoundId(soundId: string, customSounds: Pick<CustomSound, 'id'>[]): boolean {
  return isBuiltinSoundId(soundId) || customSounds.some((sound) => sound.id === soundId)
}

export function sanitizeDefaultSoundId(
  soundId: string | undefined,
  customSounds: Pick<CustomSound, 'id'>[],
): string {
  if (soundId && isKnownSoundId(soundId, customSounds)) return soundId
  return FALLBACK_SOUND_ID
}

export function audioMimeType(filePath: string): string {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.mp3')) return 'audio/mpeg'
  if (lower.endsWith('.ogg')) return 'audio/ogg'
  return 'audio/wav'
}

export function removeCustomSound(data: AppData, soundId: string): AppData {
  const customSounds = data.customSounds.filter((sound) => sound.id !== soundId)
  const fallback = sanitizeDefaultSoundId(
    data.settings.defaultSoundId === soundId ? FALLBACK_SOUND_ID : data.settings.defaultSoundId,
    customSounds,
  )

  return {
    ...data,
    customSounds,
    settings: { ...data.settings, defaultSoundId: fallback },
    reminders: data.reminders.map((reminder) =>
      reminder.soundId === soundId ? { ...reminder, soundId: fallback } : reminder,
    ),
    timers: data.timers.map((timer) => (timer.soundId === soundId ? { ...timer, soundId: fallback } : timer)),
  }
}

export function clampVolumePercent(volume: number): number {
  if (!Number.isFinite(volume)) return 0
  return Math.max(0, Math.min(100, volume))
}
