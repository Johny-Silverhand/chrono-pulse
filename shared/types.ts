export type ThemeId = 'neon' | 'white' | 'oled'

export type CategoryId = 'work' | 'personal' | 'urgent' | 'health' | 'study'

export type PriorityId = 'normal' | 'important' | 'alarm'

export type RepeatType = 'once' | 'daily' | 'weekdays' | 'weekends' | 'custom' | 'interval'

export type IntervalUnit = 'minutes' | 'hours'

export type ViewId =
  | 'today'
  | 'upcoming'
  | 'all'
  | 'history'
  | 'calendar'
  | 'timers'
  | 'sounds'
  | 'settings'

export type HistoryAction = 'completed' | 'snoozed' | 'missed' | 'dismissed' | 'fired'

/** ISO weekday: 1 = Monday … 7 = Sunday */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export interface OnceSchedule {
  type: 'once'
  /** Local datetime `YYYY-MM-DDTHH:MM` */
  at: string
}

export interface DailySchedule {
  type: 'daily'
  time: string
}

export interface WeekdaysSchedule {
  type: 'weekdays'
  time: string
}

export interface WeekendsSchedule {
  type: 'weekends'
  time: string
}

export interface CustomSchedule {
  type: 'custom'
  time: string
  days: IsoWeekday[]
}

export interface IntervalSchedule {
  type: 'interval'
  every: number
  unit: IntervalUnit
  windowStart?: string | null
  windowEnd?: string | null
  /** ISO timestamp used as the interval origin */
  anchorAt: string
}

export type Schedule =
  | OnceSchedule
  | DailySchedule
  | WeekdaysSchedule
  | WeekendsSchedule
  | CustomSchedule
  | IntervalSchedule

export interface Reminder {
  id: string
  title: string
  note: string
  category: CategoryId
  priority: PriorityId
  enabled: boolean
  soundId: string
  volume: number | null
  loop: boolean | null
  schedule: Schedule
  snoozeUntil: string | null
  lastFiredAt: string | null
  lastOccurrenceAt: string | null
  createdAt: string
  updatedAt: string
  completed: boolean
}

export interface CountdownTimer {
  id: string
  label: string
  durationMs: number
  remainingMs: number
  running: boolean
  startedAt: number | null
  endsAt: number | null
  soundId: string
  volume: number | null
  loop: boolean | null
  createdAt: string
}

export interface HistoryEntry {
  id: string
  reminderId: string | null
  timerId: string | null
  title: string
  note: string
  scheduledAt: string
  firedAt: string
  action: HistoryAction
  snoozeMinutes?: number
  missed?: boolean
}

export interface CustomSound {
  id: string
  name: string
  filename: string
  addedAt: string
}

export interface AppSettings {
  theme: ThemeId
  defaultVolume: number
  defaultSoundId: string
  loopUntilDismissed: boolean
  minimizeToTray: boolean
  openAtLogin: boolean
  startMinimized: boolean
  alarmsPaused: boolean
}

export interface MissedAlarm {
  reminderId: string
  title: string
  note: string
  scheduledAt: string
  priority: PriorityId
  category: CategoryId
}

export interface AppData {
  version: 1
  reminders: Reminder[]
  timers: CountdownTimer[]
  history: HistoryEntry[]
  settings: AppSettings
  customSounds: CustomSound[]
  lastTickAt: string
  pendingMissed: MissedAlarm[]
}

export interface AlarmPayload {
  kind: 'reminder' | 'timer' | 'test'
  id: string
  title: string
  note: string
  scheduledAt: string
  priority: PriorityId
  category: CategoryId
  soundId: string
  volume: number
  loop: boolean
  missed: boolean
  soundUrl: string
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'ready' | 'error'
  version?: string
  progress?: number
  message?: string
}

export interface SoundPreviewPayload {
  url: string
  volume: number
}

export interface ChronoApi {
  getState: () => Promise<AppData>
  saveReminder: (reminder: Reminder) => Promise<AppData>
  deleteReminder: (id: string) => Promise<AppData>
  toggleReminder: (id: string, enabled: boolean) => Promise<AppData>
  completeReminder: (id: string) => Promise<AppData>
  startTimer: (timer: Partial<CountdownTimer> & { durationMs: number; label: string }) => Promise<AppData>
  pauseTimer: (id: string) => Promise<AppData>
  resumeTimer: (id: string) => Promise<AppData>
  cancelTimer: (id: string) => Promise<AppData>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppData>
  clearHistory: () => Promise<AppData>
  acknowledgeMissed: () => Promise<AppData>
  testAlarm: () => Promise<void>
  pauseAlarms: (paused: boolean) => Promise<AppData>
  playSound: (soundId: string, volume?: number) => Promise<void>
  stopSound: () => Promise<void>
  pickCustomSound: () => Promise<AppData>
  deleteCustomSound: (id: string) => Promise<AppData>
  getSoundUrl: (soundId: string) => Promise<string>
  checkUpdates: () => Promise<UpdateStatus>
  installUpdate: () => Promise<void>
  getUpdateStatus: () => Promise<UpdateStatus>
  getAppInfo: () => Promise<{ version: string; packaged: boolean; platform: string }>
  onState: (cb: (data: AppData) => void) => () => void
  onUpdateStatus: (cb: (status: UpdateStatus) => void) => () => void
  onAlarm: (cb: (payload: AlarmPayload) => void) => () => void
  onSoundPreview: (cb: (payload: SoundPreviewPayload) => void) => () => void
  onSoundStop: (cb: () => void) => () => void
}

export interface AlarmApi {
  getPayload: () => Promise<AlarmPayload | null>
  dismiss: () => Promise<void>
  snooze: (minutes: number) => Promise<void>
  onPayload: (cb: (payload: AlarmPayload) => void) => () => void
}

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  work: 'Работа',
  personal: 'Личное',
  urgent: 'Срочно',
  health: 'Здоровье',
  study: 'Учёба',
}

export const PRIORITY_LABELS: Record<PriorityId, string> = {
  normal: 'Обычный',
  important: 'Важный',
  alarm: 'Тревога',
}

export const WEEKDAY_LABELS: Record<IsoWeekday, string> = {
  1: 'Пн',
  2: 'Вт',
  3: 'Ср',
  4: 'Чт',
  5: 'Пт',
  6: 'Сб',
  7: 'Вс',
}

export const BUILTIN_SOUNDS = [
  { id: 'gentle-chime', file: 'gentle-chime.wav', name: 'Мягкий колокольчик' },
  { id: 'crystal-bell', file: 'crystal-bell.wav', name: 'Хрустальный звон' },
  { id: 'digital-alarm', file: 'digital-alarm.wav', name: 'Цифровой будильник' },
  { id: 'radar-pulse', file: 'radar-pulse.wav', name: 'Радар' },
  { id: 'urgent-siren', file: 'urgent-siren.wav', name: 'Тревога (Сирена)' },
  { id: 'tactical-alert', file: 'tactical-alert.wav', name: 'Тактический сигнал' },
  { id: 'sci-fi-beacon', file: 'sci-fi-beacon.wav', name: 'Неон-маяк' },
  { id: 'soft-piano', file: 'soft-piano.wav', name: 'Утреннее пианино' },
  { id: 'classic-bell', file: 'classic-bell.wav', name: 'Классический звонок' },
  { id: 'zen-gong', file: 'zen-gong.wav', name: 'Дзен-гонг' },
] as const

export type BuiltinSoundId = (typeof BUILTIN_SOUNDS)[number]['id']
