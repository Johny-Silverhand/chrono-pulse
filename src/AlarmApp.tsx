import { useEffect, useMemo, useRef, useState } from 'react'
import { MOCK_ALARM } from './mock'
import type { AlarmPayload } from '../shared/types'
import { CATEGORY_LABELS, PRIORITY_LABELS } from '../shared/types'

export default function AlarmApp() {
  const [payload, setPayload] = useState<AlarmPayload | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const mock = !window.chronoAlarm

  useEffect(() => {
    if (window.chronoAlarm) {
      void window.chronoAlarm.getPayload().then((p) => p && setPayload(p))
      return window.chronoAlarm.onPayload(setPayload)
    }
    setPayload(MOCK_ALARM)
    return undefined
  }, [])

  useEffect(() => {
    if (!payload) return
    const audio = new Audio(payload.soundUrl || `./sounds/${payload.soundId}.wav`)
    audio.loop = payload.loop
    audio.volume = Math.max(0, Math.min(1, payload.volume / 100))
    audioRef.current = audio
    void audio.play().catch(() => undefined)
    return () => {
      audio.pause()
      audio.src = ''
    }
  }, [payload])

  const urgent = payload?.priority === 'alarm'
  const when = useMemo(() => {
    if (!payload) return ''
    return new Date(payload.scheduledAt).toLocaleString('ru-RU', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    })
  }, [payload])

  const stopAudio = () => {
    audioRef.current?.pause()
  }

  const dismiss = async () => {
    stopAudio()
    if (window.chronoAlarm) await window.chronoAlarm.dismiss()
  }

  const snooze = async (minutes: number) => {
    stopAudio()
    if (window.chronoAlarm) await window.chronoAlarm.snooze(minutes)
  }

  if (!payload) {
    return (
      <div className="alarm-shell">
        <div className="alarm-card">Загрузка тревоги…</div>
      </div>
    )
  }

  return (
    <div className={`alarm-shell ${urgent ? 'urgent' : 'calm'} ${mock ? 'mock' : ''}`}>
      <div className="alarm-card">
        <div className="pulse-wrap">
          <div className="pulse-ring" />
          <div className="pulse-ring delay" />
          <div className="pulse-core">{urgent ? '⚠' : '◉'}</div>
        </div>
        <div className="alarm-kicker">{payload.missed ? 'Пропущенное напоминание' : urgent ? 'Тревога' : 'Напоминание'}</div>
        <h1>{payload.title}</h1>
        {payload.note ? <p className="alarm-note">{payload.note}</p> : null}
        <div className="alarm-meta">
          <span>{when}</span>
          <span>{CATEGORY_LABELS[payload.category]}</span>
          <span>{PRIORITY_LABELS[payload.priority]}</span>
        </div>
        <div className="sound-indicator">
          <span className="eq">
            <i />
            <i />
            <i />
            <i />
          </span>
          Звук включён · громкость {payload.volume}% {payload.loop ? '· повтор до отключения' : ''}
        </div>
        <button className="btn-dismiss" onClick={() => void dismiss()}>
          Выключить / Выполнено
        </button>
        <div className="snooze-row">
          <button onClick={() => void snooze(5)}>Отложить 5 мин</button>
          <button onClick={() => void snooze(10)}>Отложить 10 мин</button>
          <button onClick={() => void snooze(30)}>Отложить 30 мин</button>
        </div>
      </div>
    </div>
  )
}
