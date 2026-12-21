import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { emptyData } from '../shared/defaults'
import { loadAppData, saveAppData } from '../shared/persistence'
import { reminder } from './helpers'

const tmpFiles: string[] = []

afterEach(() => {
  for (const file of tmpFiles) {
    fs.rmSync(file, { force: true })
    fs.rmSync(`${file}.tmp`, { force: true })
  }
  tmpFiles.length = 0
})

describe('persistence', () => {
  it('round-trips reminders, settings and history through atomic JSON storage', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronopulse-'))
    const file = path.join(dir, 'chronopulse-data.json')
    tmpFiles.push(file)

    const data = emptyData(new Date('2026-12-21T08:00:00'))
    data.settings.theme = 'oled'
    data.settings.defaultVolume = 64
    data.reminders = [reminder({ type: 'daily', time: '07:30' }, { title: 'Зарядка', category: 'health' })]
    data.history = [
      {
        id: 'h1',
        reminderId: data.reminders[0].id,
        timerId: null,
        title: 'Зарядка',
        note: '',
        scheduledAt: '2026-12-20T07:30:00.000Z',
        firedAt: '2026-12-20T07:30:01.000Z',
        action: 'completed',
      },
    ]

    saveAppData(file, data)
    expect(fs.existsSync(file)).toBe(true)
    const leftoverTmp = fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'))
    expect(leftoverTmp).toHaveLength(0)

    const loaded = loadAppData(file)
    expect(loaded.settings.theme).toBe('oled')
    expect(loaded.settings.defaultVolume).toBe(64)
    expect(loaded.reminders).toHaveLength(1)
    expect(loaded.reminders[0].title).toBe('Зарядка')
    expect(loaded.reminders[0].schedule).toEqual({ type: 'daily', time: '07:30' })
    expect(loaded.history[0].action).toBe('completed')
  })

  it('returns defaults when the data file is missing', () => {
    const file = path.join(os.tmpdir(), `missing-${Date.now()}.json`)
    const loaded = loadAppData(file, new Date('2026-12-21T08:00:00'))
    expect(loaded.reminders).toEqual([])
    expect(loaded.settings.minimizeToTray).toBe(true)
  })
})
