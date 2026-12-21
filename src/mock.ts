import { blankReminder, emptyData } from '../shared/defaults'
import type { AppData, Reminder } from '../shared/types'
import { formatDate, pad2 } from '../shared/datetime'

function atToday(hours: number, minutes: number): string {
  const d = new Date()
  return `${formatDate(d)}T${pad2(hours)}:${pad2(minutes)}`
}

function reminder(partial: Partial<Reminder> & Pick<Reminder, 'title' | 'schedule'>): Reminder {
  return {
    ...blankReminder(),
    ...partial,
    id: partial.id || `demo_${Math.random().toString(36).slice(2, 8)}`,
  }
}

export function createMockData(): AppData {
  const data = emptyData()
  const now = new Date()
  data.settings.theme = 'neon'
  data.reminders = [
    reminder({
      id: 'demo_standup',
      title: 'Планёрка команды',
      note: 'Короткий статус по спринту и блокерам.',
      category: 'work',
      priority: 'important',
      schedule: { type: 'weekdays', time: '10:00' },
      soundId: 'digital-alarm',
    }),
    reminder({
      id: 'demo_water',
      title: 'Выпить воды',
      note: 'Стакан воды и короткая разминка.',
      category: 'health',
      priority: 'normal',
      schedule: {
        type: 'interval',
        every: 45,
        unit: 'minutes',
        windowStart: '09:00',
        windowEnd: '21:00',
        anchorAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0).toISOString(),
      },
      soundId: 'gentle-chime',
    }),
    reminder({
      id: 'demo_call',
      title: 'Созвон с заказчиком',
      note: 'Демо ChronoPulse и сбор обратной связи.',
      category: 'work',
      priority: 'alarm',
      schedule: { type: 'once', at: atToday(Math.min(23, now.getHours() + 1), 30) },
      soundId: 'urgent-siren',
    }),
    reminder({
      id: 'demo_study',
      title: 'Повторить конспект',
      note: 'Глава 4 — планирование и привычки.',
      category: 'study',
      priority: 'normal',
      schedule: { type: 'custom', time: '19:30', days: [1, 3, 5] },
      soundId: 'soft-piano',
    }),
    reminder({
      id: 'demo_weekend',
      title: 'Утренняя пробежка',
      note: 'Парк, 5 км в спокойном темпе.',
      category: 'health',
      priority: 'important',
      schedule: { type: 'weekends', time: '08:30' },
      soundId: 'classic-bell',
    }),
    reminder({
      id: 'demo_evening',
      title: 'Вечерний дневник',
      note: 'Три пункта дня и план на завтра.',
      category: 'personal',
      priority: 'normal',
      schedule: { type: 'daily', time: '21:15' },
      soundId: 'zen-gong',
    }),
  ]
  data.history = [
    {
      id: 'h1',
      reminderId: 'demo_standup',
      timerId: null,
      title: 'Планёрка команды',
      note: 'Короткий статус по спринту.',
      scheduledAt: new Date(now.getTime() - 26 * 3600_000).toISOString(),
      firedAt: new Date(now.getTime() - 26 * 3600_000).toISOString(),
      action: 'completed',
    },
    {
      id: 'h2',
      reminderId: 'demo_water',
      timerId: null,
      title: 'Выпить воды',
      note: '',
      scheduledAt: new Date(now.getTime() - 50 * 60_000).toISOString(),
      firedAt: new Date(now.getTime() - 50 * 60_000).toISOString(),
      action: 'snoozed',
      snoozeMinutes: 10,
    },
  ]
  data.timers = [
    {
      id: 'timer_demo',
      label: 'Фокус-сессия',
      durationMs: 25 * 60_000,
      remainingMs: 18 * 60_000 + 42_000,
      running: true,
      startedAt: Date.now() - 6 * 60_000,
      endsAt: Date.now() + 18 * 60_000 + 42_000,
      soundId: 'sci-fi-beacon',
      volume: null,
      loop: null,
      createdAt: now.toISOString(),
    },
  ]
  return data
}

export const MOCK_ALARM = {
  kind: 'reminder' as const,
  id: 'demo_call',
  title: 'Созвон с заказчиком',
  note: 'Демо ChronoPulse и сбор обратной связи. Подготовьте слайды и список вопросов.',
  scheduledAt: new Date().toISOString(),
  priority: 'alarm' as const,
  category: 'work' as const,
  soundId: 'urgent-siren',
  volume: 86,
  loop: true,
  missed: false,
  soundUrl: './sounds/urgent-siren.wav',
}
