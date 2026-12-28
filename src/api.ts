import { createMockData } from './mock'
import { playPreviewSound, stopPreviewSound } from './preview'
import { removeCustomSound, sanitizeDefaultSoundId } from '../shared/sounds'
import type { AppData, ChronoApi, CountdownTimer, Reminder } from '../shared/types'
import { createTimerId } from '../shared/defaults'

let mockState = createMockData()
const listeners = new Set<(data: AppData) => void>()

function emit(): AppData {
  for (const cb of listeners) cb(mockState)
  return mockState
}

function createMockApi(): ChronoApi {
  return {
    getState: async () => mockState,
    saveReminder: async (reminder: Reminder) => {
      const idx = mockState.reminders.findIndex((r) => r.id === reminder.id)
      if (idx >= 0) mockState.reminders[idx] = reminder
      else mockState.reminders.unshift(reminder)
      return emit()
    },
    deleteReminder: async (id: string) => {
      mockState = { ...mockState, reminders: mockState.reminders.filter((r) => r.id !== id) }
      return emit()
    },
    toggleReminder: async (id, enabled) => {
      mockState = {
        ...mockState,
        reminders: mockState.reminders.map((r) => (r.id === id ? { ...r, enabled } : r)),
      }
      return emit()
    },
    completeReminder: async (id) => {
      mockState = {
        ...mockState,
        reminders: mockState.reminders.map((r) => (r.id === id ? { ...r, completed: r.schedule.type === 'once' } : r)),
      }
      return emit()
    },
    startTimer: async (timer) => {
      const now = Date.now()
      const item: CountdownTimer = {
        id: createTimerId(),
        label: timer.label,
        durationMs: timer.durationMs,
        remainingMs: timer.durationMs,
        running: true,
        startedAt: now,
        endsAt: now + timer.durationMs,
        soundId: timer.soundId || mockState.settings.defaultSoundId,
        volume: timer.volume ?? null,
        loop: timer.loop ?? null,
        createdAt: new Date().toISOString(),
      }
      mockState = { ...mockState, timers: [item, ...mockState.timers] }
      return emit()
    },
    pauseTimer: async (id) => {
      mockState = {
        ...mockState,
        timers: mockState.timers.map((t) =>
          t.id === id && t.endsAt
            ? { ...t, running: false, remainingMs: Math.max(0, t.endsAt - Date.now()), endsAt: null }
            : t,
        ),
      }
      return emit()
    },
    resumeTimer: async (id) => {
      mockState = {
        ...mockState,
        timers: mockState.timers.map((t) =>
          t.id === id ? { ...t, running: true, startedAt: Date.now(), endsAt: Date.now() + t.remainingMs } : t,
        ),
      }
      return emit()
    },
    cancelTimer: async (id) => {
      mockState = { ...mockState, timers: mockState.timers.filter((t) => t.id !== id) }
      return emit()
    },
    updateSettings: async (patch) => {
      const settings = { ...mockState.settings, ...patch }
      settings.defaultSoundId = sanitizeDefaultSoundId(settings.defaultSoundId, mockState.customSounds)
      mockState = { ...mockState, settings }
      return emit()
    },
    clearHistory: async () => {
      mockState = { ...mockState, history: [] }
      return emit()
    },
    acknowledgeMissed: async () => {
      mockState = { ...mockState, pendingMissed: [] }
      return emit()
    },
    testAlarm: async () => {
      window.open('./alarm.html?mock=1', 'chronopulse-alarm', 'width=460,height=540')
    },
    pauseAlarms: async (paused) => {
      mockState = { ...mockState, settings: { ...mockState.settings, alarmsPaused: paused } }
      return emit()
    },
    playSound: async (soundId) => {
      const file = soundId.startsWith('custom_') ? null : `./sounds/${soundId}.wav`
      if (!file) return
      await playPreviewSound(file, mockState.settings.defaultVolume)
    },
    stopSound: async () => {
      stopPreviewSound()
    },
    pickCustomSound: async () => mockState,
    deleteCustomSound: async (id) => {
      mockState = removeCustomSound(mockState, id)
      return emit()
    },
    getSoundUrl: async (soundId) => `./sounds/${soundId}.wav`,
    checkUpdates: async () => ({ state: 'not-available', message: 'Установлена актуальная версия 1.0.0' }),
    installUpdate: async () => undefined,
    getUpdateStatus: async () => ({ state: 'idle' }),
    getAppInfo: async () => ({ version: '1.0.0', packaged: false, platform: 'browser' }),
    onState: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    onUpdateStatus: () => () => undefined,
    onAlarm: () => () => undefined,
    onSoundPreview: () => () => undefined,
    onSoundStop: () => () => undefined,
  }
}

export function getApi(): ChronoApi {
  return window.chronopulse ?? createMockApi()
}

export function isMockRuntime(): boolean {
  return !window.chronopulse
}
