import { contextBridge, ipcRenderer } from 'electron'
import type {
  AlarmPayload,
  AppData,
  AppSettings,
  ChronoApi,
  CountdownTimer,
  Reminder,
  SoundPreviewPayload,
  UpdateStatus,
} from '../shared/types'

const api: ChronoApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  saveReminder: (reminder: Reminder) => ipcRenderer.invoke('reminder:save', reminder),
  deleteReminder: (id: string) => ipcRenderer.invoke('reminder:delete', id),
  toggleReminder: (id: string, enabled: boolean) => ipcRenderer.invoke('reminder:toggle', id, enabled),
  completeReminder: (id: string) => ipcRenderer.invoke('reminder:complete', id),
  startTimer: (timer: Partial<CountdownTimer> & { durationMs: number; label: string }) =>
    ipcRenderer.invoke('timer:start', timer),
  pauseTimer: (id: string) => ipcRenderer.invoke('timer:pause', id),
  resumeTimer: (id: string) => ipcRenderer.invoke('timer:resume', id),
  cancelTimer: (id: string) => ipcRenderer.invoke('timer:cancel', id),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  acknowledgeMissed: () => ipcRenderer.invoke('missed:ack'),
  testAlarm: () => ipcRenderer.invoke('alarm:test'),
  pauseAlarms: (paused: boolean) => ipcRenderer.invoke('alarm:pause', paused),
  playSound: (soundId: string, volume?: number) => ipcRenderer.invoke('sound:play', soundId, volume),
  stopSound: () => ipcRenderer.invoke('sound:stop'),
  pickCustomSound: () => ipcRenderer.invoke('sound:pick'),
  deleteCustomSound: (id: string) => ipcRenderer.invoke('sound:delete-custom', id),
  getSoundUrl: (soundId: string) => ipcRenderer.invoke('sound:url', soundId),
  checkUpdates: () => ipcRenderer.invoke('updates:check'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  getUpdateStatus: () => ipcRenderer.invoke('updates:status'),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  onState: (cb: (data: AppData) => void) => {
    const listener = (_event: unknown, data: AppData) => cb(data)
    ipcRenderer.on('state:changed', listener)
    return () => ipcRenderer.removeListener('state:changed', listener)
  },
  onUpdateStatus: (cb: (status: UpdateStatus) => void) => {
    const listener = (_event: unknown, status: UpdateStatus) => cb(status)
    ipcRenderer.on('updates:status', listener)
    return () => ipcRenderer.removeListener('updates:status', listener)
  },
  onAlarm: (cb: (payload: AlarmPayload) => void) => {
    const listener = (_event: unknown, payload: AlarmPayload) => cb(payload)
    ipcRenderer.on('alarm:preview', listener)
    return () => ipcRenderer.removeListener('alarm:preview', listener)
  },
  onSoundPreview: (cb: (payload: SoundPreviewPayload) => void) => {
    const listener = (_event: unknown, payload: SoundPreviewPayload) => cb(payload)
    ipcRenderer.on('sound:preview', listener)
    return () => ipcRenderer.removeListener('sound:preview', listener)
  },
  onSoundStop: (cb: () => void) => {
    const listener = () => cb()
    ipcRenderer.on('sound:stop', listener)
    return () => ipcRenderer.removeListener('sound:stop', listener)
  },
}

contextBridge.exposeInMainWorld('chronopulse', api)
