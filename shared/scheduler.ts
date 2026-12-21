import {
  addDays,
  atTimeOnDate,
  isoWeekday,
  parseLocalDateTime,
  startOfDay,
  timeToMinutes,
} from './datetime'
import type { IsoWeekday, Reminder, Schedule } from './types'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

export function intervalMs(schedule: Extract<Schedule, { type: 'interval' }>): number {
  const every = Math.max(1, Math.floor(schedule.every || 1))
  return schedule.unit === 'hours' ? every * 60 * MINUTE : every * MINUTE
}

export function isInActiveWindow(date: Date, windowStart?: string | null, windowEnd?: string | null): boolean {
  if (!windowStart || !windowEnd) return true
  const current = date.getHours() * 60 + date.getMinutes()
  const start = timeToMinutes(windowStart)
  const end = timeToMinutes(windowEnd)
  if (start === end) return true
  if (start < end) return current >= start && current < end
  return current >= start || current < end
}

function windowStartOnOrAfter(from: Date, windowStart: string, windowEnd: string): Date {
  const startToday = atTimeOnDate(from, windowStart)
  if (isInActiveWindow(from, windowStart, windowEnd)) {
    return from
  }
  if (from.getTime() < startToday.getTime()) {
    const startMin = timeToMinutes(windowStart)
    const endMin = timeToMinutes(windowEnd)
    if (startMin > endMin) {
      // overnight window: if we are after end and before start, wait until today's start
      return startToday
    }
    return startToday
  }
  return atTimeOnDate(addDays(from, 1), windowStart)
}

function nextWindowOpen(from: Date, windowStart: string, windowEnd: string): Date {
  if (isInActiveWindow(from, windowStart, windowEnd)) return from
  return windowStartOnOrAfter(from, windowStart, windowEnd)
}

function matchesDay(schedule: Schedule, date: Date): boolean {
  const iso = isoWeekday(date)
  switch (schedule.type) {
    case 'daily':
    case 'once':
    case 'interval':
      return true
    case 'weekdays':
      return iso >= 1 && iso <= 5
    case 'weekends':
      return iso === 6 || iso === 7
    case 'custom':
      return schedule.days.includes(iso)
    default:
      return false
  }
}

function nextClockOccurrence(time: string, after: Date, predicate: (d: Date) => boolean): Date | null {
  for (let i = 0; i < 16; i += 1) {
    const day = addDays(startOfDay(after), i)
    if (!predicate(day)) continue
    const candidate = atTimeOnDate(day, time)
    if (candidate.getTime() > after.getTime()) return candidate
  }
  return null
}

export function nextIntervalOccurrence(schedule: Extract<Schedule, { type: 'interval' }>, after: Date): Date {
  const step = intervalMs(schedule)
  const anchor = new Date(schedule.anchorAt)
  const anchorMs = Number.isNaN(anchor.getTime()) ? after.getTime() : anchor.getTime()
  let candidateMs: number
  if (after.getTime() < anchorMs) {
    candidateMs = anchorMs
  } else {
    const elapsed = after.getTime() - anchorMs
    const steps = Math.floor(elapsed / step) + 1
    candidateMs = anchorMs + steps * step
  }
  let candidate = new Date(candidateMs)
  const start = schedule.windowStart
  const end = schedule.windowEnd
  if (start && end) {
    let guard = 0
    while (!isInActiveWindow(candidate, start, end) && guard < 10_000) {
      const open = nextWindowOpen(candidate, start, end)
      if (open.getTime() > candidate.getTime()) {
        candidate = open
      } else {
        candidate = new Date(candidate.getTime() + step)
      }
      guard += 1
    }
  }
  return candidate
}

export function getNextScheduleOccurrence(schedule: Schedule, after: Date): Date | null {
  switch (schedule.type) {
    case 'once': {
      const at = parseLocalDateTime(schedule.at)
      return at.getTime() > after.getTime() ? at : null
    }
    case 'daily':
      return nextClockOccurrence(schedule.time, after, () => true)
    case 'weekdays':
      return nextClockOccurrence(schedule.time, after, (d) => matchesDay(schedule, d))
    case 'weekends':
      return nextClockOccurrence(schedule.time, after, (d) => matchesDay(schedule, d))
    case 'custom':
      if (!schedule.days.length) return null
      return nextClockOccurrence(schedule.time, after, (d) => matchesDay(schedule, d))
    case 'interval':
      return nextIntervalOccurrence(schedule, after)
    default:
      return null
  }
}

export function getNextFireTime(reminder: Reminder, now: Date): Date | null {
  if (!reminder.enabled) return null
  if (reminder.schedule.type === 'once' && reminder.completed) return null
  if (reminder.snoozeUntil) {
    const snooze = new Date(reminder.snoozeUntil)
    if (!Number.isNaN(snooze.getTime()) && snooze.getTime() > now.getTime()) {
      return snooze
    }
  }
  const after = reminder.lastOccurrenceAt ? new Date(Math.max(now.getTime(), new Date(reminder.lastOccurrenceAt).getTime())) : now
  // Next fire is strictly after `now`, unless we want due detection separately.
  return getNextScheduleOccurrence(reminder.schedule, after.getTime() > now.getTime() ? after : now)
}

export function getDueOccurrence(reminder: Reminder, previousTick: Date, now: Date): Date | null {
  if (!reminder.enabled) return null
  if (reminder.schedule.type === 'once' && reminder.completed) return null

  if (reminder.snoozeUntil) {
    const snooze = new Date(reminder.snoozeUntil)
    if (!Number.isNaN(snooze.getTime()) && snooze.getTime() <= now.getTime() && snooze.getTime() > previousTick.getTime()) {
      return snooze
    }
    if (!Number.isNaN(snooze.getTime()) && snooze.getTime() > now.getTime()) {
      return null
    }
  }

  const windowStart = previousTick
  let cursor = new Date(windowStart.getTime())
  // Find occurrences in (previousTick, now]
  for (let i = 0; i < 500; i += 1) {
    const next = getNextScheduleOccurrence(reminder.schedule, cursor)
    if (!next) return null
    if (next.getTime() > now.getTime()) return null
    if (next.getTime() > previousTick.getTime() && next.getTime() <= now.getTime()) {
      if (reminder.lastOccurrenceAt) {
        const last = new Date(reminder.lastOccurrenceAt).getTime()
        if (next.getTime() <= last) {
          cursor = next
          continue
        }
      }
      return next
    }
    cursor = next
  }
  return null
}

export function collectOccurrences(schedule: Schedule, fromExclusive: Date, toInclusive: Date, limit = 200): Date[] {
  const result: Date[] = []
  let cursor = fromExclusive
  for (let i = 0; i < limit; i += 1) {
    const next = getNextScheduleOccurrence(schedule, cursor)
    if (!next || next.getTime() > toInclusive.getTime()) break
    result.push(next)
    cursor = next
  }
  return result
}

export function detectMissedAlarms(reminders: Reminder[], lastTickAt: Date, now: Date): Array<{ reminder: Reminder; scheduledAt: Date }> {
  if (now.getTime() - lastTickAt.getTime() < 1500) return []
  const missed: Array<{ reminder: Reminder; scheduledAt: Date }> = []
  for (const reminder of reminders) {
    if (!reminder.enabled) continue
    if (reminder.schedule.type === 'once' && reminder.completed) continue
    const occurrences = collectOccurrences(reminder.schedule, lastTickAt, now, 400)
    const relevant = occurrences.filter((occ) => {
      if (reminder.lastOccurrenceAt && occ.getTime() <= new Date(reminder.lastOccurrenceAt).getTime()) return false
      if (reminder.snoozeUntil) {
        const snooze = new Date(reminder.snoozeUntil).getTime()
        if (snooze > lastTickAt.getTime() && snooze <= now.getTime()) return false
      }
      return true
    })
    if (reminder.snoozeUntil) {
      const snooze = new Date(reminder.snoozeUntil)
      if (snooze.getTime() > lastTickAt.getTime() && snooze.getTime() <= now.getTime()) {
        missed.push({ reminder, scheduledAt: snooze })
        continue
      }
    }
    if (relevant.length) {
      missed.push({ reminder, scheduledAt: relevant[relevant.length - 1] })
    }
  }
  return missed
}

export function reminderOccursOnDate(reminder: Reminder, date: Date): boolean {
  if (reminder.schedule.type === 'once') {
    const at = parseLocalDateTime(reminder.schedule.at)
    return at.getFullYear() === date.getFullYear() && at.getMonth() === date.getMonth() && at.getDate() === date.getDate()
  }
  if (reminder.schedule.type === 'interval') return reminder.enabled
  return matchesDay(reminder.schedule, date)
}

export function describeSchedule(reminder: Reminder): string {
  const s = reminder.schedule
  switch (s.type) {
    case 'once': {
      const at = parseLocalDateTime(s.at)
      return at.toLocaleString('ru-RU', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })
    }
    case 'daily':
      return `Каждый день в ${s.time}`
    case 'weekdays':
      return `Пн–Пт в ${s.time}`
    case 'weekends':
      return `Сб–Вс в ${s.time}`
    case 'custom': {
      const labels: Record<IsoWeekday, string> = { 1: 'Пн', 2: 'Вт', 3: 'Ср', 4: 'Чт', 5: 'Пт', 6: 'Сб', 7: 'Вс' }
      const days = [...s.days].sort((a, b) => a - b).map((d) => labels[d]).join(', ')
      return `${days || 'дни не выбраны'} в ${s.time}`
    }
    case 'interval': {
      const unit = s.unit === 'hours' ? (s.every === 1 ? 'час' : s.every < 5 ? 'часа' : 'часов') : s.every === 1 ? 'минуту' : s.every < 5 ? 'минуты' : 'минут'
      const window = s.windowStart && s.windowEnd ? ` · ${s.windowStart}–${s.windowEnd}` : ''
      return `Каждые ${s.every} ${unit}${window}`
    }
    default:
      return ''
  }
}

export function snoozeReminder(reminder: Reminder, minutes: number, now: Date): Reminder {
  const until = new Date(now.getTime() + minutes * MINUTE)
  return {
    ...reminder,
    snoozeUntil: until.toISOString(),
    updatedAt: now.toISOString(),
  }
}

export function markFired(reminder: Reminder, occurrence: Date, now: Date): Reminder {
  const onceDone = reminder.schedule.type === 'once'
  return {
    ...reminder,
    lastFiredAt: now.toISOString(),
    lastOccurrenceAt: occurrence.toISOString(),
    snoozeUntil: null,
    completed: onceDone ? reminder.completed : reminder.completed,
    updatedAt: now.toISOString(),
  }
}

export { DAY, MINUTE }
