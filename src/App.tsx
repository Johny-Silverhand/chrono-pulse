import { useEffect, useMemo, useState } from 'react'
import { getApi, isMockRuntime } from './api'
import { playPreviewSound, stopPreviewSound } from './preview'
import { blankReminder } from '../shared/defaults'
import {
  MONTHS_RU,
  WEEKDAYS_SHORT_RU,
  addDays,
  formatDate,
  formatDuration,
  formatTime,
  isSameDay,
  startOfDay,
} from '../shared/datetime'
import { describeSchedule, getNextFireTime, reminderOccursOnDate } from '../shared/scheduler'
import type {
  AppData,
  CategoryId,
  IsoWeekday,
  PriorityId,
  Reminder,
  RepeatType,
  ThemeId,
  UpdateStatus,
  ViewId,
} from '../shared/types'
import { BUILTIN_SOUNDS, CATEGORY_LABELS, PRIORITY_LABELS, WEEKDAY_LABELS } from '../shared/types'

const api = getApi()

const NAV: { id: ViewId; label: string }[] = [
  { id: 'today', label: 'Сегодня' },
  { id: 'upcoming', label: 'Предстоящие' },
  { id: 'all', label: 'Все' },
  { id: 'history', label: 'История' },
  { id: 'calendar', label: 'Календарь' },
  { id: 'timers', label: 'Таймеры' },
  { id: 'sounds', label: 'Пак звуков' },
  { id: 'settings', label: 'Настройки' },
]

function nextLabel(reminder: Reminder, now: Date): string {
  const next = getNextFireTime(reminder, now)
  if (!next) return reminder.completed ? 'Выполнено' : 'Нет ближайшего запуска'
  return next.toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export default function App() {
  const [data, setData] = useState<AppData | null>(null)
  const [view, setView] = useState<ViewId>('today')
  const [now, setNow] = useState(() => new Date())
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()))
  const [monthCursor, setMonthCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [editor, setEditor] = useState<Reminder | null>(null)
  const [customH, setCustomH] = useState('00')
  const [customM, setCustomM] = useState('10')
  const [customS, setCustomS] = useState('00')
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'idle' })
  const [appVersion, setAppVersion] = useState('1.0.0')

  useEffect(() => {
    void api.getState().then(setData)
    void api.getAppInfo().then((info) => setAppVersion(info.version))
    void api.getUpdateStatus().then(setUpdate)
    const offState = api.onState(setData)
    const offUpd = api.onUpdateStatus(setUpdate)
    const offPreview = api.onSoundPreview((payload) => {
      void playPreviewSound(payload.url, payload.volume)
    })
    const offStop = api.onSoundStop(() => stopPreviewSound())
    const timer = window.setInterval(() => setNow(new Date()), 250)
    return () => {
      offState()
      offUpd()
      offPreview()
      offStop()
      stopPreviewSound()
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (data) document.documentElement.dataset.theme = data.settings.theme
  }, [data])

  const reminders = data?.reminders ?? []
  const todayItems = useMemo(
    () => reminders.filter((r) => r.enabled && reminderOccursOnDate(r, now) && !(r.schedule.type === 'once' && r.completed)),
    [reminders, now],
  )
  const upcomingItems = useMemo(() => {
    return reminders
      .filter((r) => r.enabled && !(r.schedule.type === 'once' && r.completed))
      .map((r) => ({ r, next: getNextFireTime(r, now) }))
      .filter((x) => x.next)
      .sort((a, b) => a.next!.getTime() - b.next!.getTime())
  }, [reminders, now])
  const calendarItems = useMemo(
    () => reminders.filter((r) => reminderOccursOnDate(r, selectedDate)),
    [reminders, selectedDate],
  )

  if (!data) return <div className="main">Загрузка ChronoPulse…</div>

  const saveReminder = async (reminder: Reminder) => {
    const next = await api.saveReminder({ ...reminder, updatedAt: new Date().toISOString() })
    setData(next)
    setEditor(null)
  }

  const openNew = (date = selectedDate) => {
    const draft = blankReminder(now)
    draft.soundId = data.settings.defaultSoundId
    if (draft.schedule.type === 'once') {
      draft.schedule = { type: 'once', at: `${formatDate(date)}T${formatTime(new Date(now.getTime() + 3600_000))}` }
    }
    setEditor(draft)
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src="./logo.svg" alt="ChronoPulse" />
          <div>
            <h1>ChronoPulse</h1>
            <p>arach tech · v{appVersion}</p>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => setView(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="theme-switch">
          <div className="muted">Тема</div>
          <div className="theme-row">
            {([
              ['neon', 'Неон'],
              ['white', 'Белая'],
              ['oled', 'Чёрная OLED'],
            ] as [ThemeId, string][]).map(([id, label]) => (
              <button
                key={id}
                className={data.settings.theme === id ? 'active' : ''}
                onClick={() => void api.updateSettings({ theme: id }).then(setData)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="side-actions">
          <button className="primary" onClick={() => openNew(now)}>
            Новое напоминание
          </button>
          <button className="ghost" onClick={() => void api.testAlarm()}>
            Тест тревоги
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <div>
            <div className="clock">
              {now.toLocaleTimeString('ru-RU')}
              <span>
                {now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
                {isMockRuntime() ? ' · демо-режим' : ''}
              </span>
            </div>
          </div>
          <button className="ghost" onClick={() => void api.pauseAlarms(!data.settings.alarmsPaused).then(setData)}>
            {data.settings.alarmsPaused ? 'Возобновить тревоги' : 'Пауза всех тревог'}
          </button>
        </div>

        {data.pendingMissed.length > 0 && (
          <div className="glass banner">
            <div>
              <strong>Пропущенные напоминания: {data.pendingMissed.length}</strong>
              <div className="muted">
                Пока компьютер был выключен или спал, сработали: {data.pendingMissed.map((m) => m.title).join(', ')}
              </div>
            </div>
            <button className="primary" onClick={() => void api.acknowledgeMissed().then(setData)}>
              Понятно
            </button>
          </div>
        )}

        {(view === 'today' || view === 'upcoming' || view === 'all' || view === 'calendar') && (
          <div className="layout-2">
            <section className="glass panel">
              <div className="toolbar">
                <h2>
                  {view === 'today' && 'Напоминания на сегодня'}
                  {view === 'upcoming' && 'Предстоящие'}
                  {view === 'all' && 'Все напоминания'}
                  {view === 'calendar' && `План на ${selectedDate.toLocaleDateString('ru-RU')}`}
                </h2>
                <button className="ghost" onClick={() => openNew(view === 'calendar' ? selectedDate : now)}>
                  Добавить
                </button>
              </div>
              <ReminderList
                items={
                  view === 'today'
                    ? todayItems
                    : view === 'upcoming'
                      ? upcomingItems.map((x) => x.r)
                      : view === 'calendar'
                        ? calendarItems
                        : reminders
                }
                now={now}
                onEdit={setEditor}
                onToggle={(id, enabled) => void api.toggleReminder(id, enabled).then(setData)}
                onDelete={(id) => void api.deleteReminder(id).then(setData)}
                onComplete={(id) => void api.completeReminder(id).then(setData)}
              />
            </section>
            <CalendarPanel
              monthCursor={monthCursor}
              selectedDate={selectedDate}
              reminders={reminders}
              now={now}
              onMonth={setMonthCursor}
              onSelect={(d) => {
                setSelectedDate(d)
                setView('calendar')
              }}
              upcoming={upcomingItems.slice(0, 5)}
            />
          </div>
        )}

        {view === 'history' && (
          <section className="glass panel">
            <div className="toolbar">
              <h2>История</h2>
              <button className="ghost" onClick={() => void api.clearHistory().then(setData)}>
                Очистить
              </button>
            </div>
            <div className="history-list">
              {data.history.length === 0 && <div className="muted">Пока нет записей.</div>}
              {data.history.map((h) => (
                <article key={h.id} className="history-card">
                  <div>
                    <h3>{h.title}</h3>
                    <div className="muted">
                      {new Date(h.firedAt).toLocaleString('ru-RU')} · {actionLabel(h.action)}
                      {h.snoozeMinutes ? ` на ${h.snoozeMinutes} мин` : ''}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {view === 'timers' && (
          <section className="glass panel">
            <h2>Быстрые таймеры</h2>
            <div className="timer-presets">
              {[
                ['5 мин', 5 * 60_000],
                ['15 мин', 15 * 60_000],
                ['30 мин', 30 * 60_000],
                ['1 час', 60 * 60_000],
              ].map(([label, ms]) => (
                <button key={String(label)} className="chip" onClick={() => void api.startTimer({ label: String(label), durationMs: Number(ms) }).then(setData)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="form-grid" style={{ marginTop: 14 }}>
              <label>
                Свой таймер ЧЧ:ММ:СС
                <div className="timer-presets">
                  <input value={customH} onChange={(e) => setCustomH(e.target.value)} />
                  <input value={customM} onChange={(e) => setCustomM(e.target.value)} />
                  <input value={customS} onChange={(e) => setCustomS(e.target.value)} />
                  <button
                    className="primary"
                    onClick={() => {
                      const ms = (Number(customH) * 3600 + Number(customM) * 60 + Number(customS)) * 1000
                      if (ms > 0) void api.startTimer({ label: 'Свой таймер', durationMs: ms }).then(setData)
                    }}
                  >
                    Старт
                  </button>
                </div>
              </label>
            </div>
            <div className="reminder-list" style={{ marginTop: 18 }}>
              {data.timers.length === 0 && <div className="muted">Нет активных таймеров.</div>}
              {data.timers.map((timer) => {
                const remaining = timer.running && timer.endsAt ? Math.max(0, timer.endsAt - now.getTime()) : timer.remainingMs
                const progress = timer.durationMs ? ((timer.durationMs - remaining) / timer.durationMs) * 100 : 0
                return (
                  <div key={timer.id} className="timer-stage glass panel">
                    <div className="ring" style={{ ['--p' as string]: `${progress}%` }}>
                      <strong>{formatDuration(remaining)}</strong>
                    </div>
                    <div>
                      <h3>{timer.label}</h3>
                      <div className="muted">{timer.running ? 'Идёт отсчёт' : 'Пауза'}</div>
                      <div className="timer-presets" style={{ marginTop: 12 }}>
                        {timer.running ? (
                          <button className="ghost" onClick={() => void api.pauseTimer(timer.id).then(setData)}>
                            Пауза
                          </button>
                        ) : (
                          <button className="ghost" onClick={() => void api.resumeTimer(timer.id).then(setData)}>
                            Продолжить
                          </button>
                        )}
                        <button className="danger" onClick={() => void api.cancelTimer(timer.id).then(setData)}>
                          Сбросить
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {view === 'sounds' && (
          <section className="glass panel">
            <h2>Пак звуков</h2>
            <div className="volume-row">
              <span>Громкость по умолчанию: {data.settings.defaultVolume}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={data.settings.defaultVolume}
                onChange={(e) => void api.updateSettings({ defaultVolume: Number(e.target.value) }).then(setData)}
              />
            </div>
            <label className="toggle" style={{ margin: '12px 0' }}>
              <span>Повторять звук до отключения</span>
              <input
                type="checkbox"
                checked={data.settings.loopUntilDismissed}
                onChange={(e) => void api.updateSettings({ loopUntilDismissed: e.target.checked }).then(setData)}
              />
            </label>
            <div className="toolbar">
              <button className="primary" onClick={() => void api.pickCustomSound().then(setData)}>
                Загрузить свой звук
              </button>
              <button className="ghost" onClick={() => void api.stopSound()}>
                Стоп
              </button>
            </div>
            <div className="sound-list">
              {BUILTIN_SOUNDS.map((sound) => (
                <article key={sound.id} className="sound-card">
                  <div>
                    <h3>{sound.name}</h3>
                    <div className="muted">{sound.file}</div>
                  </div>
                  <div className="timer-presets">
                    <button className="ghost" onClick={() => void api.playSound(sound.id)}>
                      Слушать
                    </button>
                    <button
                      className={data.settings.defaultSoundId === sound.id ? 'chip active' : 'chip'}
                      onClick={() => void api.updateSettings({ defaultSoundId: sound.id }).then(setData)}
                    >
                      По умолчанию
                    </button>
                  </div>
                </article>
              ))}
              {data.customSounds.map((sound) => (
                <article key={sound.id} className="sound-card">
                  <div>
                    <h3>{sound.name}</h3>
                    <div className="muted">Пользовательский звук</div>
                  </div>
                  <div className="timer-presets">
                    <button className="ghost" onClick={() => void api.playSound(sound.id)}>
                      Слушать
                    </button>
                    <button
                      className={data.settings.defaultSoundId === sound.id ? 'chip active' : 'chip'}
                      onClick={() => void api.updateSettings({ defaultSoundId: sound.id }).then(setData)}
                    >
                      По умолчанию
                    </button>
                    <button className="danger" onClick={() => void api.deleteCustomSound(sound.id).then(setData)}>
                      Удалить
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {view === 'settings' && (
          <section className="glass panel">
            <h2>Настройки</h2>
            <div className="settings-grid">
              <h3>Система</h3>
              <label className="toggle">
                <span>Запускать вместе с Windows</span>
                <input
                  type="checkbox"
                  checked={data.settings.openAtLogin}
                  onChange={(e) => void api.updateSettings({ openAtLogin: e.target.checked }).then(setData)}
                />
              </label>
              <label className="toggle">
                <span>Запускать свёрнутым в трей</span>
                <input
                  type="checkbox"
                  checked={data.settings.startMinimized}
                  onChange={(e) => void api.updateSettings({ startMinimized: e.target.checked }).then(setData)}
                />
              </label>
              <label className="toggle">
                <span>Сворачивать в трей при закрытии окна</span>
                <input
                  type="checkbox"
                  checked={data.settings.minimizeToTray}
                  onChange={(e) => void api.updateSettings({ minimizeToTray: e.target.checked }).then(setData)}
                />
              </label>
              <h3>Обновления</h3>
              <div className="muted">Текущая версия: {appVersion}</div>
              <div className="timer-presets">
                <button className="primary" onClick={() => void api.checkUpdates().then(setUpdate)}>
                  Проверить обновления
                </button>
                <button className="ghost" disabled={update.state !== 'ready'} onClick={() => void api.installUpdate()}>
                  Установить и перезапустить
                </button>
              </div>
              {update.message && <div className="muted">{update.message}</div>}
              <div className="progress">
                <span style={{ width: `${update.progress ?? (update.state === 'ready' ? 100 : 0)}%` }} />
              </div>
            </div>
          </section>
        )}
      </main>

      {editor && (
        <ReminderEditor
          value={editor}
          customSounds={data.customSounds}
          onChange={setEditor}
          onClose={() => setEditor(null)}
          onSave={() => void saveReminder(editor)}
        />
      )}
    </div>
  )
}

function actionLabel(action: string): string {
  switch (action) {
    case 'completed':
      return 'Выполнено'
    case 'snoozed':
      return 'Отложено'
    case 'missed':
      return 'Пропущено'
    case 'dismissed':
      return 'Закрыто'
    default:
      return 'Сработало'
  }
}

function ReminderList({
  items,
  now,
  onEdit,
  onToggle,
  onDelete,
  onComplete,
}: {
  items: Reminder[]
  now: Date
  onEdit: (r: Reminder) => void
  onToggle: (id: string, enabled: boolean) => void
  onDelete: (id: string) => void
  onComplete: (id: string) => void
}) {
  if (!items.length) return <div className="muted">Напоминаний нет. Добавьте первое.</div>
  return (
    <div className="reminder-list">
      {items.map((item) => (
        <article key={item.id} className="reminder-card">
          <div>
            <h3>{item.title || 'Без названия'}</h3>
            <div className="muted">{describeSchedule(item)}</div>
            <div className="muted">Далее: {nextLabel(item, now)}</div>
            {item.note ? <div className="muted">{item.note}</div> : null}
            <div className="meta" style={{ marginTop: 8 }}>
              <span className="badge">{CATEGORY_LABELS[item.category]}</span>
              <span className={`badge ${item.priority}`}>{PRIORITY_LABELS[item.priority]}</span>
              {!item.enabled && <span className="badge off">Выкл</span>}
            </div>
          </div>
          <div className="reminder-actions">
            <button className="ghost" onClick={() => onToggle(item.id, !item.enabled)}>
              {item.enabled ? 'Выкл' : 'Вкл'}
            </button>
            <button className="ghost" onClick={() => onEdit(item)}>
              Изменить
            </button>
            <button className="ghost" onClick={() => onComplete(item.id)}>
              Готово
            </button>
            <button className="danger" onClick={() => onDelete(item.id)}>
              Удалить
            </button>
          </div>
        </article>
      ))}
    </div>
  )
}

function CalendarPanel({
  monthCursor,
  selectedDate,
  reminders,
  now,
  onMonth,
  onSelect,
  upcoming,
}: {
  monthCursor: Date
  selectedDate: Date
  reminders: Reminder[]
  now: Date
  onMonth: (d: Date) => void
  onSelect: (d: Date) => void
  upcoming: { r: Reminder; next: Date | null }[]
}) {
  const start = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1)
  const startOffset = (start.getDay() + 6) % 7
  const gridStart = addDays(start, -startOffset)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  return (
    <section className="glass panel">
      <div className="calendar-head">
        <button className="ghost" onClick={() => onMonth(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))}>
          ←
        </button>
        <h2>
          {MONTHS_RU[monthCursor.getMonth()]} {monthCursor.getFullYear()}
        </h2>
        <button className="ghost" onClick={() => onMonth(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))}>
          →
        </button>
      </div>
      <div className="cal-grid">
        {WEEKDAYS_SHORT_RU.map((d) => (
          <div key={d} className="dow">
            {d}
          </div>
        ))}
        {cells.map((day) => {
          const inMonth = day.getMonth() === monthCursor.getMonth()
          const has = reminders.some((r) => r.enabled && r.schedule.type !== 'interval' && reminderOccursOnDate(r, day))
          return (
            <button
              key={day.toISOString()}
              className={`cal-cell ${inMonth ? '' : 'muted-day'} ${isSameDay(day, now) ? 'today' : ''} ${isSameDay(day, selectedDate) ? 'selected' : ''}`}
              onClick={() => onSelect(startOfDay(day))}
            >
              {day.getDate()}
              {has ? <div className="dot" /> : null}
            </button>
          )
        })}
      </div>
      <h2 style={{ marginTop: 18 }}>Ближайшие тревоги</h2>
      <div className="reminder-list">
        {upcoming.map(({ r, next }) => (
          <article key={r.id} className="history-card">
            <div>
              <h3>{r.title}</h3>
              <div className="muted">{next ? next.toLocaleString('ru-RU') : describeSchedule(r)}</div>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function ReminderEditor({
  value,
  customSounds,
  onChange,
  onClose,
  onSave,
}: {
  value: Reminder
  customSounds: AppData['customSounds']
  onChange: (r: Reminder) => void
  onClose: () => void
  onSave: () => void
}) {
  const schedule = value.schedule
  const setScheduleType = (type: RepeatType) => {
    const time = 'time' in schedule ? schedule.time : formatTime(new Date())
    if (type === 'once') onChange({ ...value, schedule: { type: 'once', at: `${formatDate(new Date())}T${time}` } })
    if (type === 'daily') onChange({ ...value, schedule: { type: 'daily', time } })
    if (type === 'weekdays') onChange({ ...value, schedule: { type: 'weekdays', time } })
    if (type === 'weekends') onChange({ ...value, schedule: { type: 'weekends', time } })
    if (type === 'custom') onChange({ ...value, schedule: { type: 'custom', time, days: [1, 2, 3, 4, 5] } })
    if (type === 'interval') {
      onChange({
        ...value,
        schedule: { type: 'interval', every: 30, unit: 'minutes', windowStart: '09:00', windowEnd: '21:00', anchorAt: new Date().toISOString() },
      })
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="glass modal" onClick={(e) => e.stopPropagation()}>
        <h2>{value.title ? 'Изменить напоминание' : 'Новое напоминание'}</h2>
        <div className="form-grid">
          <label className="full">
            Название
            <input value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} />
          </label>
          <label className="full">
            Заметка
            <textarea value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} />
          </label>
          <label>
            Категория
            <select value={value.category} onChange={(e) => onChange({ ...value, category: e.target.value as CategoryId })}>
              {Object.entries(CATEGORY_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Приоритет
            <select value={value.priority} onChange={(e) => onChange({ ...value, priority: e.target.value as PriorityId })}>
              {Object.entries(PRIORITY_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Повтор
            <select value={schedule.type} onChange={(e) => setScheduleType(e.target.value as RepeatType)}>
              <option value="once">Один раз, точная дата и время</option>
              <option value="daily">Каждый день</option>
              <option value="weekdays">Пн–Пт</option>
              <option value="weekends">Сб–Вс</option>
              <option value="custom">Свои дни недели</option>
              <option value="interval">Интервал</option>
            </select>
          </label>
          {schedule.type === 'once' && (
            <label>
              Дата и время
              <input
                type="datetime-local"
                value={schedule.at}
                onChange={(e) => onChange({ ...value, schedule: { type: 'once', at: e.target.value } })}
              />
            </label>
          )}
          {schedule.type !== 'once' && schedule.type !== 'interval' && (
            <label>
              Время
              <input
                type="time"
                value={schedule.time}
                onChange={(e) => onChange({ ...value, schedule: { ...schedule, time: e.target.value } })}
              />
            </label>
          )}
          {schedule.type === 'custom' && (
            <div className="full days">
              {(Object.keys(WEEKDAY_LABELS) as unknown as IsoWeekday[]).map((day) => {
                const n = Number(day) as IsoWeekday
                const active = schedule.days.includes(n)
                return (
                  <button
                    key={n}
                    className={active ? 'chip active' : 'chip'}
                    onClick={() =>
                      onChange({
                        ...value,
                        schedule: {
                          ...schedule,
                          days: active ? schedule.days.filter((d) => d !== n) : [...schedule.days, n],
                        },
                      })
                    }
                  >
                    {WEEKDAY_LABELS[n]}
                  </button>
                )
              })}
            </div>
          )}
          {schedule.type === 'interval' && (
            <>
              <label>
                Каждые
                <input
                  type="number"
                  min={1}
                  value={schedule.every}
                  onChange={(e) => onChange({ ...value, schedule: { ...schedule, every: Number(e.target.value) } })}
                />
              </label>
              <label>
                Единица
                <select
                  value={schedule.unit}
                  onChange={(e) => onChange({ ...value, schedule: { ...schedule, unit: e.target.value as 'minutes' | 'hours' } })}
                >
                  <option value="minutes">минут</option>
                  <option value="hours">часов</option>
                </select>
              </label>
              <label>
                Окно с
                <input
                  type="time"
                  value={schedule.windowStart || ''}
                  onChange={(e) => onChange({ ...value, schedule: { ...schedule, windowStart: e.target.value } })}
                />
              </label>
              <label>
                Окно до
                <input
                  type="time"
                  value={schedule.windowEnd || ''}
                  onChange={(e) => onChange({ ...value, schedule: { ...schedule, windowEnd: e.target.value } })}
                />
              </label>
            </>
          )}
          <label>
            Звук
            <select value={value.soundId} onChange={(e) => onChange({ ...value, soundId: e.target.value })}>
              {BUILTIN_SOUNDS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              {customSounds.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Громкость ({value.volume ?? 'по умолчанию'})
            <input
              type="range"
              min={0}
              max={100}
              value={value.volume ?? 80}
              onChange={(e) => onChange({ ...value, volume: Number(e.target.value) })}
            />
          </label>
          <label className="toggle full">
            <span>Повторять звук до отключения</span>
            <input type="checkbox" checked={Boolean(value.loop)} onChange={(e) => onChange({ ...value, loop: e.target.checked })} />
          </label>
        </div>
        <div className="modal-actions">
          <button className="ghost" onClick={onClose}>
            Отмена
          </button>
          <button className="primary" onClick={onSave} disabled={!value.title.trim()}>
            Сохранить
          </button>
        </div>
      </div>
    </div>
  )
}
