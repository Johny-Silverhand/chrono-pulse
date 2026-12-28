import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { emptyData } from '../shared/defaults'
import { loadAppData, saveAppData } from '../shared/persistence'
import {
  FALLBACK_SOUND_ID,
  audioMimeType,
  clampVolumePercent,
  isKnownSoundId,
  removeCustomSound,
  sanitizeDefaultSoundId,
} from '../shared/sounds'
import type { CustomSound } from '../shared/types'
import { reminder } from './helpers'

const tmpFiles: string[] = []

afterEach(() => {
  for (const file of tmpFiles) {
    fs.rmSync(file, { force: true })
  }
  tmpFiles.length = 0
})

function customSound(id = 'custom_demo'): CustomSound {
  return {
    id,
    name: 'mine.mp3',
    filename: `${id}.mp3`,
    addedAt: '2026-12-21T08:00:00.000Z',
  }
}

describe('sound defaults', () => {
  it('accepts built-in and custom ids and falls back when the id is unknown', () => {
    const custom = [customSound()]
    expect(isKnownSoundId('crystal-bell', custom)).toBe(true)
    expect(isKnownSoundId('custom_demo', custom)).toBe(true)
    expect(isKnownSoundId('missing', custom)).toBe(false)
    expect(sanitizeDefaultSoundId('custom_demo', custom)).toBe('custom_demo')
    expect(sanitizeDefaultSoundId('nope', custom)).toBe(FALLBACK_SOUND_ID)
    expect(sanitizeDefaultSoundId(undefined, custom)).toBe(FALLBACK_SOUND_ID)
  })

  it('rolls the default sound back to a built-in tone when the active custom sound is deleted', () => {
    const data = emptyData(new Date('2026-12-21T08:00:00'))
    data.customSounds = [customSound(), customSound('custom_other')]
    data.settings.defaultSoundId = 'custom_demo'
    data.reminders = [reminder({ type: 'daily', time: '09:00' }, { soundId: 'custom_demo' })]
    data.timers = [
      {
        id: 't1',
        label: 'Таймер',
        durationMs: 60_000,
        remainingMs: 60_000,
        running: false,
        startedAt: null,
        endsAt: null,
        soundId: 'custom_demo',
        volume: null,
        loop: null,
        createdAt: '2026-12-21T08:00:00.000Z',
      },
    ]

    const next = removeCustomSound(data, 'custom_demo')
    expect(next.customSounds.map((sound) => sound.id)).toEqual(['custom_other'])
    expect(next.settings.defaultSoundId).toBe(FALLBACK_SOUND_ID)
    expect(next.reminders[0].soundId).toBe(FALLBACK_SOUND_ID)
    expect(next.timers[0].soundId).toBe(FALLBACK_SOUND_ID)
  })

  it('keeps another custom default when a different custom sound is deleted', () => {
    const data = emptyData(new Date('2026-12-21T08:00:00'))
    data.customSounds = [customSound(), customSound('custom_other')]
    data.settings.defaultSoundId = 'custom_other'

    const next = removeCustomSound(data, 'custom_demo')
    expect(next.settings.defaultSoundId).toBe('custom_other')
    expect(next.customSounds).toHaveLength(1)
  })

  it('maps audio extensions to MIME types and clamps volume', () => {
    expect(audioMimeType('alert.mp3')).toBe('audio/mpeg')
    expect(audioMimeType('alert.ogg')).toBe('audio/ogg')
    expect(audioMimeType('alert.wav')).toBe('audio/wav')
    expect(clampVolumePercent(140)).toBe(100)
    expect(clampVolumePercent(-4)).toBe(0)
    expect(clampVolumePercent(Number.NaN)).toBe(0)
  })
})

describe('custom default persistence', () => {
  it('round-trips a custom default sound id through JSON storage', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronopulse-sound-'))
    const file = path.join(dir, 'chronopulse-data.json')
    tmpFiles.push(file)

    const data = emptyData(new Date('2026-12-21T08:00:00'))
    data.customSounds = [customSound()]
    data.settings.defaultSoundId = 'custom_demo'
    saveAppData(file, data)

    const loaded = loadAppData(file)
    expect(loaded.settings.defaultSoundId).toBe('custom_demo')
    expect(loaded.customSounds[0].filename).toBe('custom_demo.mp3')
  })

  it('sanitizes a missing default sound id on load', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronopulse-sound-'))
    const file = path.join(dir, 'chronopulse-data.json')
    tmpFiles.push(file)

    const data = emptyData(new Date('2026-12-21T08:00:00'))
    data.settings.defaultSoundId = 'custom_gone'
    saveAppData(file, data)

    const loaded = loadAppData(file)
    expect(loaded.settings.defaultSoundId).toBe(FALLBACK_SOUND_ID)
  })
})
