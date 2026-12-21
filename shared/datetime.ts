export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function formatTime(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function formatDateTimeLocal(d: Date): string {
  return `${formatDate(d)}T${formatTime(d)}`
}

export function parseTime(time: string): { hours: number; minutes: number } {
  const [h, m] = time.split(':').map((part) => Number(part))
  return { hours: h || 0, minutes: m || 0 }
}

export function parseLocalDateTime(value: string): Date {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const [datePart, timePart = '00:00'] = normalized.split('T')
  const [y, m, d] = datePart.split('-').map(Number)
  const [hh, mm, ss] = timePart.split(':').map(Number)
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, ss || 0, 0)
}

export function atTimeOnDate(base: Date, time: string): Date {
  const { hours, minutes } = parseTime(time)
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hours, minutes, 0, 0)
}

export function addDays(d: Date, days: number): Date {
  const next = new Date(d.getTime())
  next.setDate(next.getDate() + days)
  return next
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** JS getDay(): 0 Sunday … 6 Saturday → ISO 1 Monday … 7 Sunday */
export function isoWeekday(d: Date): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const day = d.getDay()
  return (day === 0 ? 7 : day) as 1 | 2 | 3 | 4 | 5 | 6 | 7
}

export function minutesOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes()
}

export function timeToMinutes(time: string): number {
  const { hours, minutes } = parseTime(time)
  return hours * 60 + minutes
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function formatRuDateTime(value: string | Date): string {
  const d = typeof value === 'string' ? (value.includes('T') && value.length <= 16 ? parseLocalDateTime(value) : new Date(value)) : value
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatRuTime(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(d.getTime()) && typeof value === 'string' && /^\d{2}:\d{2}$/.test(value)) {
    return value
  }
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`
}

export const MONTHS_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
]

export const WEEKDAYS_SHORT_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
