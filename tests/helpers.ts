import { blankReminder } from '../shared/defaults'
import type { Reminder, Schedule } from '../shared/types'

export function local(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): Date {
  return new Date(y, m - 1, d, hh, mm, ss, 0)
}

export function reminder(schedule: Schedule, extra: Partial<Reminder> = {}): Reminder {
  return {
    ...blankReminder(local(2026, 12, 21, 8, 0)),
    id: extra.id || 'r1',
    title: extra.title || 'Тест',
    schedule,
    ...extra,
  }
}
