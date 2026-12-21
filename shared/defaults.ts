import type { AppData, AppSettings, Reminder } from './types'

export const DATA_FILE_NAME = 'chronopulse-data.json'

export function defaultSettings(packagedWindows = false): AppSettings {
  return {
    theme: 'neon',
    defaultVolume: 80,
    defaultSoundId: 'gentle-chime',
    loopUntilDismissed: true,
    minimizeToTray: true,
    openAtLogin: packagedWindows,
    startMinimized: false,
    alarmsPaused: false,
  }
}

export function emptyData(now = new Date(), packagedWindows = false): AppData {
  return {
    version: 1,
    reminders: [],
    timers: [],
    history: [],
    settings: defaultSettings(packagedWindows),
    customSounds: [],
    lastTickAt: now.toISOString(),
    pendingMissed: [],
  }
}

export function createReminderId(): string {
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function createTimerId(): string {
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function createHistoryId(): string {
  return `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function blankReminder(now = new Date()): Reminder {
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const nextHour = new Date(now.getTime() + 60 * 60 * 1000)
  const time = `${pad(nextHour.getHours())}:${pad(nextHour.getMinutes())}`
  return {
    id: createReminderId(),
    title: '',
    note: '',
    category: 'personal',
    priority: 'normal',
    enabled: true,
    soundId: 'gentle-chime',
    volume: null,
    loop: null,
    schedule: { type: 'once', at: `${date}T${time}` },
    snoozeUntil: null,
    lastFiredAt: null,
    lastOccurrenceAt: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    completed: false,
  }
}
