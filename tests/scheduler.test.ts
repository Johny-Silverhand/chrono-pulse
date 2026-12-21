import { describe, expect, it } from 'vitest'
import {
  detectMissedAlarms,
  getDueOccurrence,
  getNextFireTime,
  getNextScheduleOccurrence,
  snoozeReminder,
} from '../shared/scheduler'
import { local, reminder } from './helpers'

describe('next-fire calculation', () => {
  it('returns the exact one-time datetime when it is still in the future', () => {
    const next = getNextScheduleOccurrence({ type: 'once', at: '2026-12-21T15:30' }, local(2026, 12, 21, 15, 0))
    expect(next?.getTime()).toBe(local(2026, 12, 21, 15, 30).getTime())
  })

  it('returns null for a one-time reminder that already passed', () => {
    const next = getNextScheduleOccurrence({ type: 'once', at: '2026-12-21T15:30' }, local(2026, 12, 21, 15, 30))
    expect(next).toBeNull()
  })

  it('schedules a daily reminder later today or tomorrow', () => {
    const morning = getNextScheduleOccurrence({ type: 'daily', time: '09:00' }, local(2026, 12, 21, 8, 0))
    const evening = getNextScheduleOccurrence({ type: 'daily', time: '09:00' }, local(2026, 12, 21, 10, 0))
    expect(morning?.getTime()).toBe(local(2026, 12, 21, 9, 0).getTime())
    expect(evening?.getTime()).toBe(local(2026, 12, 22, 9, 0).getTime())
  })

  it('skips the weekend for weekday reminders', () => {
    // Friday 25 Dec 2026 after 18:00 → Monday 28 Dec
    const next = getNextScheduleOccurrence({ type: 'weekdays', time: '18:00' }, local(2026, 12, 25, 19, 0))
    expect(next?.getTime()).toBe(local(2026, 12, 28, 18, 0).getTime())
  })

  it('uses Saturday/Sunday for weekend reminders', () => {
    const next = getNextScheduleOccurrence({ type: 'weekends', time: '08:30' }, local(2026, 12, 25, 12, 0))
    expect(next?.getTime()).toBe(local(2026, 12, 26, 8, 30).getTime())
  })

  it('honours a custom subset of weekdays', () => {
    // Monday 21 Dec 2026, custom Mon/Wed/Fri 10:00, after 10:00 → Wednesday
    const next = getNextScheduleOccurrence(
      { type: 'custom', time: '10:00', days: [1, 3, 5] },
      local(2026, 12, 21, 10, 0),
    )
    expect(next?.getTime()).toBe(local(2026, 12, 23, 10, 0).getTime())
  })

  it('computes interval repeats and respects the active window', () => {
    const schedule = {
      type: 'interval' as const,
      every: 30,
      unit: 'minutes' as const,
      windowStart: '09:00',
      windowEnd: '21:00',
      anchorAt: local(2026, 12, 21, 9, 0).toISOString(),
    }
    const beforeWindow = getNextScheduleOccurrence(schedule, local(2026, 12, 21, 8, 0))
    const inside = getNextScheduleOccurrence(schedule, local(2026, 12, 21, 10, 0))
    const afterWindow = getNextScheduleOccurrence(schedule, local(2026, 12, 21, 21, 10))
    expect(beforeWindow.getTime()).toBe(local(2026, 12, 21, 9, 0).getTime())
    expect(inside.getTime()).toBe(local(2026, 12, 21, 10, 30).getTime())
    expect(afterWindow.getTime()).toBe(local(2026, 12, 22, 9, 0).getTime())
  })

  it('lets snooze override the regular schedule', () => {
    const base = reminder({ type: 'daily', time: '09:00' })
    const snoozed = snoozeReminder(base, 10, local(2026, 12, 21, 9, 0))
    const next = getNextFireTime(snoozed, local(2026, 12, 21, 9, 1))
    expect(next?.getTime()).toBe(local(2026, 12, 21, 9, 10).getTime())
  })

  it('detects a due occurrence between ticker snapshots', () => {
    const item = reminder({ type: 'daily', time: '09:00' })
    const due = getDueOccurrence(item, local(2026, 12, 21, 8, 59, 59), local(2026, 12, 21, 9, 0, 0))
    expect(due?.getTime()).toBe(local(2026, 12, 21, 9, 0).getTime())
  })
})

describe('missed-alarm detection', () => {
  it('surfaces a daily reminder that elapsed while the PC was offline', () => {
    const item = reminder({ type: 'daily', time: '09:00' }, { title: 'Зарядка' })
    const missed = detectMissedAlarms([item], local(2026, 12, 21, 8, 0), local(2026, 12, 21, 10, 15))
    expect(missed).toHaveLength(1)
    expect(missed[0].reminder.title).toBe('Зарядка')
    expect(missed[0].scheduledAt.getTime()).toBe(local(2026, 12, 21, 9, 0).getTime())
  })

  it('does not flag reminders when the gap is a normal one-second tick', () => {
    const item = reminder({ type: 'daily', time: '09:00' })
    const missed = detectMissedAlarms([item], local(2026, 12, 21, 9, 0, 0), local(2026, 12, 21, 9, 0, 1))
    expect(missed).toHaveLength(0)
  })

  it('detects a missed one-time reminder', () => {
    const item = reminder({ type: 'once', at: '2026-12-21T07:45' })
    const missed = detectMissedAlarms([item], local(2026, 12, 21, 7, 0), local(2026, 12, 21, 8, 30))
    expect(missed).toHaveLength(1)
    expect(missed[0].scheduledAt.getTime()).toBe(local(2026, 12, 21, 7, 45).getTime())
  })
})
