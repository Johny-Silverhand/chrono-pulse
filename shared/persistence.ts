import fs from 'node:fs'
import path from 'node:path'
import { emptyData } from './defaults'
import { sanitizeDefaultSoundId } from './sounds'
import type { AppData } from './types'

export function atomicWriteFile(filePath: string, contents: string): void {
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  const fd = fs.openSync(tmp, 'w')
  try {
    fs.writeFileSync(fd, contents, 'utf8')
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  try {
    fs.renameSync(tmp, filePath)
  } catch {
    fs.copyFileSync(tmp, filePath)
    fs.unlinkSync(tmp)
  }
}

export function saveAppData(filePath: string, data: AppData): void {
  atomicWriteFile(filePath, `${JSON.stringify(data, null, 2)}\n`)
}

export function loadAppData(filePath: string, now = new Date(), packagedWindows = false): AppData {
  if (!fs.existsSync(filePath)) {
    return emptyData(now, packagedWindows)
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<AppData>
    const base = emptyData(now, packagedWindows)
    return {
      ...base,
      ...parsed,
      version: 1,
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      timers: Array.isArray(parsed.timers) ? parsed.timers : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      customSounds: Array.isArray(parsed.customSounds) ? parsed.customSounds : [],
      pendingMissed: Array.isArray(parsed.pendingMissed) ? parsed.pendingMissed : [],
      settings: {
        ...base.settings,
        ...(parsed.settings ?? {}),
        defaultSoundId: sanitizeDefaultSoundId(
          parsed.settings?.defaultSoundId ?? base.settings.defaultSoundId,
          Array.isArray(parsed.customSounds) ? parsed.customSounds : [],
        ),
      },
      lastTickAt: parsed.lastTickAt || base.lastTickAt,
    }
  } catch {
    const backup = `${filePath}.corrupt-${Date.now()}`
    try {
      fs.copyFileSync(filePath, backup)
    } catch {
      /* ignore backup failure */
    }
    return emptyData(now, packagedWindows)
  }
}
