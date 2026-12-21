import { contextBridge, ipcRenderer } from 'electron'
import type { AlarmApi, AlarmPayload } from '../shared/types'

const api: AlarmApi = {
  getPayload: () => ipcRenderer.invoke('alarm:payload'),
  dismiss: () => ipcRenderer.invoke('alarm:dismiss'),
  snooze: (minutes: number) => ipcRenderer.invoke('alarm:snooze', minutes),
  onPayload: (cb: (payload: AlarmPayload) => void) => {
    const listener = (_event: unknown, payload: AlarmPayload) => cb(payload)
    ipcRenderer.on('alarm:payload', listener)
    return () => ipcRenderer.removeListener('alarm:payload', listener)
  },
}

contextBridge.exposeInMainWorld('chronoAlarm', api)
