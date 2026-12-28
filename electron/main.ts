import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  protocol,
  Tray,
  screen,
} from 'electron'
import { autoUpdater } from 'electron-updater'
import fs from 'node:fs'
import path from 'node:path'
import { DATA_FILE_NAME, createHistoryId, createTimerId, emptyData } from '../shared/defaults'
import { loadAppData, saveAppData } from '../shared/persistence'
import { detectMissedAlarms, getDueOccurrence, markFired, snoozeReminder } from '../shared/scheduler'
import {
  FALLBACK_SOUND_ID,
  audioMimeType,
  clampVolumePercent,
  removeCustomSound,
  sanitizeDefaultSoundId,
} from '../shared/sounds'
import type {
  AlarmPayload,
  AppData,
  AppSettings,
  CountdownTimer,
  CustomSound,
  Reminder,
  UpdateStatus,
} from '../shared/types'
import { BUILTIN_SOUNDS } from '../shared/types'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'chronopulse',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
])

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL)
const startHidden = process.argv.includes('--hidden')

let mainWindow: BrowserWindow | null = null
let alarmWindow: BrowserWindow | null = null
let tray: Tray | null = null
let ticker: NodeJS.Timeout | null = null
let isQuitting = false
let data: AppData = emptyData()
let dataPath = ''
let lastTick = new Date()
let currentAlarm: AlarmPayload | null = null
const alarmQueue: AlarmPayload[] = []
let updateStatus: UpdateStatus = { state: 'idle' }

function userDataFile(): string {
  return path.join(app.getPath('userData'), DATA_FILE_NAME)
}

function customSoundsDir(): string {
  return path.join(app.getPath('userData'), 'custom-sounds')
}

function soundsDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'sounds') : path.join(app.getAppPath(), 'assets', 'sounds')
}

function persist(): void {
  data.lastTickAt = new Date().toISOString()
  saveAppData(dataPath, data)
  broadcastState()
}

function broadcastState(): void {
  mainWindow?.webContents.send('state:changed', data)
}

function sendUpdate(status: UpdateStatus): void {
  updateStatus = status
  mainWindow?.webContents.send('updates:status', status)
}

function builtinFile(soundId: string): string | null {
  const found = BUILTIN_SOUNDS.find((s) => s.id === soundId)
  if (!found) return null
  return path.join(soundsDir(), found.file)
}

function customFile(soundId: string): string | null {
  const found = data.customSounds.find((s) => s.id === soundId)
  if (!found) return null
  const filePath = path.join(customSoundsDir(), found.filename)
  return fs.existsSync(filePath) ? filePath : null
}

function resolveSoundPath(soundId: string): string {
  return (
    customFile(soundId) ||
    builtinFile(soundId) ||
    customFile(data.settings.defaultSoundId) ||
    builtinFile(data.settings.defaultSoundId) ||
    path.join(soundsDir(), `${FALLBACK_SOUND_ID}.wav`)
  )
}

function soundUrl(soundId: string): string {
  const resolvedId = customFile(soundId) || builtinFile(soundId) ? soundId : sanitizeDefaultSoundId(data.settings.defaultSoundId, data.customSounds)
  const custom = data.customSounds.find((s) => s.id === resolvedId)
  if (custom && customFile(custom.id)) {
    return `chronopulse://custom/${encodeURIComponent(custom.filename)}`
  }
  const file = path.basename(resolveSoundPath(resolvedId))
  return `chronopulse://sound/${encodeURIComponent(file)}`
}

function sendSoundStop(): void {
  mainWindow?.webContents.send('sound:stop')
}

function sendSoundPreview(soundId: string, volume = data.settings.defaultVolume): void {
  sendSoundStop()
  mainWindow?.webContents.send('sound:preview', {
    url: soundUrl(soundId),
    volume: clampVolumePercent(volume),
  })
}

function applyLoginSettings(settings: AppSettings): void {
  try {
    app.setLoginItemSettings({
      openAtLogin: settings.openAtLogin,
      path: process.execPath,
      args: settings.startMinimized ? ['--hidden'] : [],
    })
  } catch {
    /* login items are Windows/macOS specific */
  }
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: '#070812',
    title: 'ChronoPulse',
    icon: app.isPackaged
      ? path.join(process.resourcesPath, 'tray-icon.png')
      : path.join(app.getAppPath(), 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  const iconCandidate = app.isPackaged
    ? path.join(process.resourcesPath, 'tray-icon.png')
    : path.join(app.getAppPath(), 'build', 'icon.png')
  if (fs.existsSync(iconCandidate)) mainWindow.setIcon(iconCandidate)

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    void mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'))
  }

  mainWindow.once('ready-to-show', () => {
    if (!startHidden && !data.settings.startMinimized) mainWindow?.show()
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting && data.settings.minimizeToTray) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function showMainWindow(): void {
  if (!mainWindow) createMainWindow()
  mainWindow?.show()
  mainWindow?.focus()
}

function alarmBounds(): { x: number; y: number; width: number; height: number } {
  const display = screen.getPrimaryDisplay().workArea
  const width = 460
  const height = 540
  return {
    width,
    height,
    x: Math.round(display.x + display.width - width - 28),
    y: Math.round(display.y + 28),
  }
}

function createAlarmWindow(): void {
  const bounds = alarmBounds()
  alarmWindow = new BrowserWindow({
    ...bounds,
    alwaysOnTop: true,
    skipTaskbar: false,
    focusable: true,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    show: false,
    title: 'ChronoPulse — Тревога',
    webPreferences: {
      preload: path.join(__dirname, 'alarm-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })
  alarmWindow.setAlwaysOnTop(true, 'screen-saver')
  alarmWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void alarmWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}/alarm.html`)
  } else {
    void alarmWindow.loadFile(path.join(app.getAppPath(), 'dist', 'alarm.html'))
  }

  alarmWindow.on('closed', () => {
    alarmWindow = null
  })
}

function showAlarm(payload: AlarmPayload): void {
  if (currentAlarm) {
    alarmQueue.push(payload)
    return
  }
  currentAlarm = payload
  if (!alarmWindow) createAlarmWindow()
  const reveal = () => {
    alarmWindow?.setBounds(alarmBounds())
    alarmWindow?.show()
    alarmWindow?.focus()
    alarmWindow?.moveTop()
    alarmWindow?.webContents.send('alarm:payload', payload)
  }
  if (alarmWindow?.webContents.isLoading()) {
    alarmWindow.webContents.once('did-finish-load', reveal)
  } else {
    reveal()
  }

  if (Notification.isSupported()) {
    const note = new Notification({
      title: payload.priority === 'alarm' ? `Тревога: ${payload.title}` : payload.title,
      body: payload.note || `Запланировано на ${new Date(payload.scheduledAt).toLocaleString('ru-RU')}`,
      silent: false,
      urgency: payload.priority === 'alarm' ? 'critical' : 'normal',
    })
    note.show()
  }
}

function closeAlarmWindow(): void {
  currentAlarm = null
  alarmWindow?.hide()
  const next = alarmQueue.shift()
  if (next) showAlarm(next)
}

function effectiveVolume(reminderVolume: number | null): number {
  return reminderVolume ?? data.settings.defaultVolume
}

function effectiveLoop(reminderLoop: boolean | null): boolean {
  return reminderLoop ?? data.settings.loopUntilDismissed
}

function fireReminder(reminder: Reminder, occurrence: Date, missed: boolean): void {
  const now = new Date()
  const idx = data.reminders.findIndex((r) => r.id === reminder.id)
  if (idx >= 0) {
    data.reminders[idx] = markFired(data.reminders[idx], occurrence, now)
  }
  data.history.unshift({
    id: createHistoryId(),
    reminderId: reminder.id,
    timerId: null,
    title: reminder.title,
    note: reminder.note,
    scheduledAt: occurrence.toISOString(),
    firedAt: now.toISOString(),
    action: missed ? 'missed' : 'fired',
    missed,
  })
  persist()
  showAlarm({
    kind: 'reminder',
    id: reminder.id,
    title: reminder.title,
    note: reminder.note,
    scheduledAt: occurrence.toISOString(),
    priority: reminder.priority,
    category: reminder.category,
    soundId: reminder.soundId || data.settings.defaultSoundId,
    volume: effectiveVolume(reminder.volume),
    loop: effectiveLoop(reminder.loop),
    missed,
    soundUrl: soundUrl(reminder.soundId || data.settings.defaultSoundId),
  })
}

function fireTimer(timer: CountdownTimer): void {
  const now = new Date()
  data.timers = data.timers.filter((t) => t.id !== timer.id)
  data.history.unshift({
    id: createHistoryId(),
    reminderId: null,
    timerId: timer.id,
    title: timer.label || 'Таймер',
    note: 'Обратный отсчёт завершён',
    scheduledAt: now.toISOString(),
    firedAt: now.toISOString(),
    action: 'fired',
  })
  persist()
  showAlarm({
    kind: 'timer',
    id: timer.id,
    title: timer.label || 'Таймер',
    note: 'Время вышло',
    scheduledAt: now.toISOString(),
    priority: 'important',
    category: 'personal',
    soundId: timer.soundId || data.settings.defaultSoundId,
    volume: effectiveVolume(timer.volume),
    loop: effectiveLoop(timer.loop),
    missed: false,
    soundUrl: soundUrl(timer.soundId || data.settings.defaultSoundId),
  })
}

function tick(): void {
  const now = new Date()
  if (!data.settings.alarmsPaused) {
    for (const reminder of data.reminders) {
      const due = getDueOccurrence(reminder, lastTick, now)
      if (due) fireReminder(reminder, due, false)
    }
    for (const timer of [...data.timers]) {
      if (!timer.running || timer.endsAt == null) continue
      const remaining = timer.endsAt - now.getTime()
      timer.remainingMs = Math.max(0, remaining)
      if (remaining <= 0) fireTimer(timer)
    }
  } else {
    for (const timer of data.timers) {
      if (!timer.running || timer.endsAt == null) continue
      timer.remainingMs = Math.max(0, timer.endsAt - now.getTime())
    }
  }
  lastTick = now
  data.lastTickAt = now.toISOString()
  if (now.getSeconds() % 5 === 0) saveAppData(dataPath, data)
  broadcastState()
}

function recoverMissed(): void {
  const now = new Date()
  const last = new Date(data.lastTickAt)
  const missed = detectMissedAlarms(data.reminders, last, now)
  if (!missed.length) return
  data.pendingMissed = missed.map((item) => ({
    reminderId: item.reminder.id,
    title: item.reminder.title,
    note: item.reminder.note,
    scheduledAt: item.scheduledAt.toISOString(),
    priority: item.reminder.priority,
    category: item.reminder.category,
  }))
  persist()
  const latest = missed[missed.length - 1]
  fireReminder(latest.reminder, latest.scheduledAt, true)
}

function createTray(): void {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'tray-icon.png')
    : path.join(app.getAppPath(), 'assets', 'tray-icon.png')
  const image = nativeImage.createFromPath(iconPath)
  tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image)
  tray.setToolTip('ChronoPulse')
  const refresh = () => {
    const menu = Menu.buildFromTemplate([
      { label: 'Открыть ChronoPulse', click: () => showMainWindow() },
      {
        label: 'Быстрый таймер 5 мин',
        click: () => {
          startTimerInternal({ durationMs: 5 * 60_000, label: 'Таймер 5 мин' })
          showMainWindow()
        },
      },
      { label: 'Тест тревоги', click: () => triggerTestAlarm() },
      {
        label: data.settings.alarmsPaused ? 'Возобновить тревоги' : 'Пауза всех тревог',
        click: () => {
          data.settings.alarmsPaused = !data.settings.alarmsPaused
          persist()
          refresh()
        },
      },
      { type: 'separator' },
      {
        label: 'Выход',
        click: () => {
          isQuitting = true
          app.quit()
        },
      },
    ])
    tray?.setContextMenu(menu)
  }
  refresh()
  tray.on('double-click', () => showMainWindow())
  tray.on('click', () => showMainWindow())
}

function startTimerInternal(input: Partial<CountdownTimer> & { durationMs: number; label: string }): void {
  const now = Date.now()
  const timer: CountdownTimer = {
    id: createTimerId(),
    label: input.label,
    durationMs: input.durationMs,
    remainingMs: input.durationMs,
    running: true,
    startedAt: now,
    endsAt: now + input.durationMs,
    soundId: input.soundId || data.settings.defaultSoundId,
    volume: input.volume ?? null,
    loop: input.loop ?? null,
    createdAt: new Date().toISOString(),
  }
  data.timers.unshift(timer)
  persist()
}

function triggerTestAlarm(): void {
  showAlarm({
    kind: 'test',
    id: 'test',
    title: 'Тестовая тревога',
    note: 'Проверка всплывающего окна, звука и кнопок отсрочки.',
    scheduledAt: new Date().toISOString(),
    priority: 'alarm',
    category: 'urgent',
    soundId: data.settings.defaultSoundId,
    volume: data.settings.defaultVolume,
    loop: data.settings.loopUntilDismissed,
    missed: false,
    soundUrl: soundUrl(data.settings.defaultSoundId),
  })
}

function registerProtocol(): void {
  protocol.handle('chronopulse', (request) => {
    const url = new URL(request.url)
    let filePath = ''
    if (url.hostname === 'sound') {
      filePath = path.join(soundsDir(), decodeURIComponent(url.pathname.replace(/^\//, '')))
    } else if (url.hostname === 'custom') {
      filePath = path.join(customSoundsDir(), decodeURIComponent(url.pathname.replace(/^\//, '')))
    }
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response('Not found', { status: 404 })
    }
    return new Response(fs.readFileSync(filePath), {
      headers: { 'content-type': audioMimeType(filePath) },
    })
  })
}

function setupUpdater(): void {
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => sendUpdate({ state: 'checking', message: 'Проверка обновлений…' }))
  autoUpdater.on('update-available', (info) =>
    sendUpdate({ state: 'available', version: info.version, message: `Доступна версия ${info.version}` }),
  )
  autoUpdater.on('update-not-available', () => sendUpdate({ state: 'not-available', message: 'Установлена актуальная версия' }))
  autoUpdater.on('download-progress', (p) =>
    sendUpdate({ state: 'downloading', progress: p.percent, message: `Загрузка ${Math.round(p.percent)}%` }),
  )
  autoUpdater.on('update-downloaded', (info) =>
    sendUpdate({ state: 'ready', version: info.version, message: 'Обновление готово к установке' }),
  )
  autoUpdater.on('error', (err) => sendUpdate({ state: 'error', message: err?.message || 'Ошибка обновления' }))
}

function registerIpc(): void {
  ipcMain.handle('state:get', () => data)
  ipcMain.handle('reminder:save', (_e, reminder: Reminder) => {
    const idx = data.reminders.findIndex((r) => r.id === reminder.id)
    const next = { ...reminder, updatedAt: new Date().toISOString() }
    if (idx >= 0) data.reminders[idx] = next
    else data.reminders.unshift(next)
    persist()
    return data
  })
  ipcMain.handle('reminder:delete', (_e, id: string) => {
    data.reminders = data.reminders.filter((r) => r.id !== id)
    persist()
    return data
  })
  ipcMain.handle('reminder:toggle', (_e, id: string, enabled: boolean) => {
    const item = data.reminders.find((r) => r.id === id)
    if (item) item.enabled = enabled
    persist()
    return data
  })
  ipcMain.handle('reminder:complete', (_e, id: string) => {
    const item = data.reminders.find((r) => r.id === id)
    if (item) {
      item.completed = item.schedule.type === 'once' ? true : item.completed
      item.snoozeUntil = null
      data.history.unshift({
        id: createHistoryId(),
        reminderId: item.id,
        timerId: null,
        title: item.title,
        note: item.note,
        scheduledAt: item.lastOccurrenceAt || new Date().toISOString(),
        firedAt: new Date().toISOString(),
        action: 'completed',
      })
    }
    persist()
    return data
  })
  ipcMain.handle('timer:start', (_e, timer) => {
    startTimerInternal(timer)
    return data
  })
  ipcMain.handle('timer:pause', (_e, id: string) => {
    const timer = data.timers.find((t) => t.id === id)
    if (timer && timer.running && timer.endsAt) {
      timer.remainingMs = Math.max(0, timer.endsAt - Date.now())
      timer.running = false
      timer.endsAt = null
    }
    persist()
    return data
  })
  ipcMain.handle('timer:resume', (_e, id: string) => {
    const timer = data.timers.find((t) => t.id === id)
    if (timer && !timer.running) {
      timer.running = true
      timer.startedAt = Date.now()
      timer.endsAt = Date.now() + timer.remainingMs
    }
    persist()
    return data
  })
  ipcMain.handle('timer:cancel', (_e, id: string) => {
    data.timers = data.timers.filter((t) => t.id !== id)
    persist()
    return data
  })
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    data.settings = { ...data.settings, ...patch }
    data.settings.defaultSoundId = sanitizeDefaultSoundId(data.settings.defaultSoundId, data.customSounds)
    data.settings.defaultVolume = clampVolumePercent(data.settings.defaultVolume)
    applyLoginSettings(data.settings)
    persist()
    return data
  })
  ipcMain.handle('history:clear', () => {
    data.history = []
    persist()
    return data
  })
  ipcMain.handle('missed:ack', () => {
    data.pendingMissed = []
    persist()
    return data
  })
  ipcMain.handle('alarm:test', () => {
    triggerTestAlarm()
  })
  ipcMain.handle('alarm:pause', (_e, paused: boolean) => {
    data.settings.alarmsPaused = paused
    persist()
    return data
  })
  ipcMain.handle('sound:url', (_e, soundId: string) => soundUrl(soundId))
  ipcMain.handle('sound:play', async (_e, soundId: string, volume?: number) => {
    sendSoundPreview(soundId, volume ?? data.settings.defaultVolume)
  })
  ipcMain.handle('sound:stop', () => {
    sendSoundStop()
  })
  ipcMain.handle('sound:pick', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Загрузить свой звук',
      filters: [{ name: 'Аудио', extensions: ['wav', 'mp3', 'ogg'] }],
      properties: ['openFile'],
    })
    if (result.canceled || !result.filePaths[0]) return data
    const src = result.filePaths[0]
    const ext = path.extname(src).toLowerCase()
    if (!['.wav', '.mp3', '.ogg'].includes(ext)) return data
    fs.mkdirSync(customSoundsDir(), { recursive: true })
    const id = `custom_${Date.now().toString(36)}`
    const filename = `${id}${ext}`
    fs.copyFileSync(src, path.join(customSoundsDir(), filename))
    const entry: CustomSound = {
      id,
      name: path.basename(src),
      filename,
      addedAt: new Date().toISOString(),
    }
    data.customSounds.push(entry)
    persist()
    return data
  })
  ipcMain.handle('sound:delete-custom', (_e, id: string) => {
    const found = data.customSounds.find((s) => s.id === id)
    if (found) {
      const file = path.join(customSoundsDir(), found.filename)
      if (fs.existsSync(file)) fs.unlinkSync(file)
      data = removeCustomSound(data, id)
      persist()
    }
    return data
  })
  ipcMain.handle('alarm:payload', () => currentAlarm)
  ipcMain.handle('alarm:dismiss', () => {
    if (currentAlarm?.kind === 'reminder') {
      const item = data.reminders.find((r) => r.id === currentAlarm?.id)
      if (item) {
        if (item.schedule.type === 'once') item.completed = true
        item.snoozeUntil = null
        data.history.unshift({
          id: createHistoryId(),
          reminderId: item.id,
          timerId: null,
          title: item.title,
          note: item.note,
          scheduledAt: currentAlarm.scheduledAt,
          firedAt: new Date().toISOString(),
          action: 'completed',
        })
        persist()
      }
    } else if (currentAlarm) {
      data.history.unshift({
        id: createHistoryId(),
        reminderId: null,
        timerId: currentAlarm.kind === 'timer' ? currentAlarm.id : null,
        title: currentAlarm.title,
        note: currentAlarm.note,
        scheduledAt: currentAlarm.scheduledAt,
        firedAt: new Date().toISOString(),
        action: 'dismissed',
      })
      persist()
    }
    closeAlarmWindow()
  })
  ipcMain.handle('alarm:snooze', (_e, minutes: number) => {
    if (currentAlarm?.kind === 'reminder') {
      const idx = data.reminders.findIndex((r) => r.id === currentAlarm?.id)
      if (idx >= 0) {
        data.reminders[idx] = snoozeReminder(data.reminders[idx], minutes, new Date())
        data.history.unshift({
          id: createHistoryId(),
          reminderId: data.reminders[idx].id,
          timerId: null,
          title: data.reminders[idx].title,
          note: data.reminders[idx].note,
          scheduledAt: currentAlarm.scheduledAt,
          firedAt: new Date().toISOString(),
          action: 'snoozed',
          snoozeMinutes: minutes,
        })
        persist()
      }
    } else if (currentAlarm?.kind === 'timer' || currentAlarm?.kind === 'test') {
      startTimerInternal({
        durationMs: minutes * 60_000,
        label: `${currentAlarm.title} · отложено ${minutes} мин`,
        soundId: currentAlarm.soundId,
      })
    }
    closeAlarmWindow()
  })
  ipcMain.handle('updates:check', async () => {
    try {
      sendUpdate({ state: 'checking', message: 'Проверка обновлений…' })
      await autoUpdater.checkForUpdates()
    } catch (err) {
      sendUpdate({ state: 'error', message: err instanceof Error ? err.message : 'Не удалось проверить обновления' })
    }
    return updateStatus
  })
  ipcMain.handle('updates:install', () => {
    autoUpdater.quitAndInstall()
  })
  ipcMain.handle('updates:status', () => updateStatus)
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    packaged: app.isPackaged,
    platform: process.platform,
  }))
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => showMainWindow())

  app.whenReady().then(() => {
    dataPath = userDataFile()
    fs.mkdirSync(customSoundsDir(), { recursive: true })
    const packagedWindows = app.isPackaged && process.platform === 'win32'
    data = loadAppData(dataPath, new Date(), packagedWindows)
    if (!fs.existsSync(dataPath)) {
      if (packagedWindows) data.settings.openAtLogin = true
      saveAppData(dataPath, data)
    }
    applyLoginSettings(data.settings)
    registerProtocol()
    registerIpc()
    setupUpdater()
    createMainWindow()
    createTray()
    lastTick = new Date(data.lastTickAt)
    recoverMissed()
    ticker = setInterval(tick, 1000)
    if (app.isPackaged) {
      autoUpdater.checkForUpdates().catch(() => undefined)
    }
  })
}

app.on('before-quit', () => {
  isQuitting = true
  if (ticker) clearInterval(ticker)
  if (dataPath) saveAppData(dataPath, data)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !data.settings.minimizeToTray) app.quit()
})

app.on('activate', () => showMainWindow())
