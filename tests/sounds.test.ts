import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUILTIN_SOUNDS } from '../shared/types'

const dir = path.resolve(__dirname, '../assets/sounds')

describe('built-in sound pack', () => {
  it('contains all 10 required wav files', () => {
    expect(BUILTIN_SOUNDS).toHaveLength(10)
    for (const sound of BUILTIN_SOUNDS) {
      const file = path.join(dir, sound.file)
      expect(fs.existsSync(file), `${sound.file} should exist`).toBe(true)
    }
  })

  it('stores non-empty PCM WAV files with a valid RIFF/WAVE header', () => {
    for (const sound of BUILTIN_SOUNDS) {
      const file = path.join(dir, sound.file)
      const buf = fs.readFileSync(file)
      expect(buf.length).toBeGreaterThan(44)
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF')
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WAVE')
      expect(buf.subarray(12, 16).toString('ascii')).toBe('fmt ')
      const audioFormat = buf.readUInt16LE(20)
      const channels = buf.readUInt16LE(22)
      const sampleRate = buf.readUInt32LE(24)
      const bits = buf.readUInt16LE(34)
      expect(audioFormat).toBe(1)
      expect(channels === 1 || channels === 2).toBe(true)
      expect(sampleRate).toBe(44100)
      expect(bits).toBe(16)
      expect(buf.includes(Buffer.from('data'))).toBe(true)
    }
  })
})
