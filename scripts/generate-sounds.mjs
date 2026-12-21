#!/usr/bin/env node
/**
 * Deterministic PCM synthesizer for the ChronoPulse built-in sound pack.
 * 16-bit 44.1 kHz stereo WAV, smooth envelopes, no hard clipping.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.resolve(__dirname, '../assets/sounds')
const PUBLIC_DIR = path.resolve(__dirname, '../public/sounds')
const SAMPLE_RATE = 44100

function clamp(x, a, b) {
  return Math.min(b, Math.max(a, x))
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function midi(n) {
  return 440 * 2 ** ((n - 69) / 12)
}

function envADSR(t, dur, a, d, s, r) {
  if (t < 0 || t > dur) return 0
  if (t < a) return a <= 0 ? 1 : t / a
  if (t < a + d) return lerp(1, s, d <= 0 ? 1 : (t - a) / d)
  if (t < dur - r) return s
  if (r <= 0) return 0
  return s * (1 - (t - (dur - r)) / r)
}

function expDecay(t, tau) {
  return Math.exp(-t / tau)
}

function softClip(x) {
  return Math.tanh(x)
}

function writeWav(filePath, left, right) {
  const n = left.length
  const dataSize = n * 2 * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(2, 22)
  buf.writeUInt32LE(SAMPLE_RATE, 24)
  buf.writeUInt32LE(SAMPLE_RATE * 4, 28)
  buf.writeUInt16LE(4, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < n; i += 1) {
    const l = clamp(Math.round(softClip(left[i]) * 32767), -32767, 32767)
    const r = clamp(Math.round(softClip(right[i]) * 32767), -32767, 32767)
    buf.writeInt16LE(l, 44 + i * 4)
    buf.writeInt16LE(r, 46 + i * 4)
  }
  fs.writeFileSync(filePath, buf)
}

function alloc(seconds) {
  const n = Math.floor(seconds * SAMPLE_RATE)
  return { n, left: new Float64Array(n), right: new Float64Array(n) }
}

function addStereo(buf, i, sample, pan = 0) {
  const p = clamp(pan, -1, 1)
  const l = Math.cos(((p + 1) * Math.PI) / 4)
  const r = Math.sin(((p + 1) * Math.PI) / 4)
  buf.left[i] += sample * l
  buf.right[i] += sample * r
}

function normalize(buf, peak = 0.86) {
  let max = 1e-9
  for (let i = 0; i < buf.n; i += 1) {
    max = Math.max(max, Math.abs(buf.left[i]), Math.abs(buf.right[i]))
  }
  const g = peak / max
  for (let i = 0; i < buf.n; i += 1) {
    buf.left[i] *= g
    buf.right[i] *= g
  }
}

function fadeEdges(buf, fadeMs = 12) {
  const fade = Math.floor((fadeMs / 1000) * SAMPLE_RATE)
  for (let i = 0; i < fade; i += 1) {
    const g = i / fade
    buf.left[i] *= g
    buf.right[i] *= g
    buf.left[buf.n - 1 - i] *= g
    buf.right[buf.n - 1 - i] *= g
  }
}

function sine(phase) {
  return Math.sin(phase)
}

function renderGentleChime() {
  const buf = alloc(2.4)
  const notes = [
    { t: 0.0, f: midi(76), tau: 0.85, pan: -0.2 },
    { t: 0.18, f: midi(83), tau: 0.95, pan: 0.15 },
    { t: 0.38, f: midi(88), tau: 1.15, pan: 0.05 },
  ]
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    let s = 0
    for (const n of notes) {
      const lt = t - n.t
      if (lt < 0) continue
      const e = envADSR(lt, 2.0, 0.008, 0.12, 0.35, 0.9) * expDecay(lt, n.tau)
      const fund = sine(2 * Math.PI * n.f * lt)
      const h2 = 0.28 * sine(2 * Math.PI * n.f * 2.01 * lt)
      const h3 = 0.08 * sine(2 * Math.PI * n.f * 3.02 * lt)
      addStereo(buf, i, (fund + h2 + h3) * e * 0.42, n.pan)
    }
  }
  normalize(buf, 0.82)
  fadeEdges(buf)
  return buf
}

function renderCrystalBell() {
  const buf = alloc(2.8)
  const partials = [
    { r: 1.0, a: 1.0, tau: 1.6 },
    { r: 2.32, a: 0.45, tau: 1.1 },
    { r: 3.01, a: 0.28, tau: 0.85 },
    { r: 4.07, a: 0.16, tau: 0.6 },
    { r: 5.43, a: 0.1, tau: 0.42 },
    { r: 6.79, a: 0.06, tau: 0.3 },
  ]
  const f0 = 1244
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    const strike = envADSR(t, 2.7, 0.002, 0.05, 0.4, 1.2)
    let s = 0
    for (const p of partials) {
      s += p.a * sine(2 * Math.PI * f0 * p.r * t) * expDecay(t, p.tau)
    }
    const shimmer = 0.04 * sine(2 * Math.PI * 18 * t) * expDecay(t, 0.4)
    addStereo(buf, i, (s * strike + shimmer) * 0.28, Math.sin(t * 2.2) * 0.25)
  }
  normalize(buf, 0.84)
  fadeEdges(buf, 16)
  return buf
}

function renderDigitalAlarm() {
  const buf = alloc(2.2)
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    const cycle = t % 0.5
    const on = cycle < 0.18 || (cycle > 0.24 && cycle < 0.42)
    const gate = on ? envADSR(cycle < 0.18 ? cycle : cycle - 0.24, 0.18, 0.004, 0.03, 0.8, 0.04) : 0
    const f = cycle < 0.22 ? 880 : 1174
    const sq = Math.tanh(3.2 * sine(2 * Math.PI * f * t))
    const click = cycle < 0.01 ? (1 - cycle / 0.01) * 0.15 : 0
    addStereo(buf, i, (sq * 0.38 + click) * gate, 0)
  }
  normalize(buf, 0.8)
  fadeEdges(buf, 8)
  return buf
}

function renderRadarPulse() {
  const buf = alloc(2.6)
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    let s = 0
    for (let k = 0; k < 4; k += 1) {
      const lt = t - k * 0.58
      if (lt < 0 || lt > 0.5) continue
      const e = envADSR(lt, 0.5, 0.004, 0.08, 0.2, 0.28) * expDecay(lt, 0.18)
      const ping = sine(2 * Math.PI * (980 - lt * 220) * lt)
      const echoT = lt - 0.12
      const echo = echoT > 0 ? 0.28 * sine(2 * Math.PI * 740 * echoT) * expDecay(echoT, 0.12) : 0
      s += (ping + echo) * e
    }
    addStereo(buf, i, s * 0.55, Math.sin(t * 3) * 0.35)
  }
  normalize(buf, 0.83)
  fadeEdges(buf)
  return buf
}

function renderUrgentSiren() {
  const buf = alloc(3.0)
  let phase = 0
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    const sweep = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.85 * t)
    const f = lerp(620, 1180, sweep)
    phase += (2 * Math.PI * f) / SAMPLE_RATE
    const tone = Math.tanh(1.8 * sine(phase))
    const body = 0.22 * sine(phase * 0.5)
    const e = envADSR(t, 3.0, 0.04, 0.1, 0.92, 0.18)
    addStereo(buf, i, (tone * 0.55 + body) * e, Math.sin(2 * Math.PI * 0.85 * t) * 0.4)
  }
  normalize(buf, 0.86)
  fadeEdges(buf, 20)
  return buf
}

function renderTacticalAlert() {
  const buf = alloc(2.1)
  const pattern = [
    { t: 0.0, f: 740, d: 0.12 },
    { t: 0.16, f: 740, d: 0.12 },
    { t: 0.4, f: 988, d: 0.22 },
    { t: 0.78, f: 740, d: 0.12 },
    { t: 0.94, f: 740, d: 0.12 },
    { t: 1.18, f: 1174, d: 0.28 },
  ]
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    let s = 0
    for (const p of pattern) {
      const lt = t - p.t
      if (lt < 0 || lt > p.d) continue
      const e = envADSR(lt, p.d, 0.003, 0.03, 0.7, 0.05)
      const tone = Math.tanh(2.4 * sine(2 * Math.PI * p.f * lt))
      const fifth = 0.25 * sine(2 * Math.PI * p.f * 1.5 * lt)
      s += (tone + fifth) * e
    }
    addStereo(buf, i, s * 0.42, 0)
  }
  normalize(buf, 0.84)
  fadeEdges(buf, 8)
  return buf
}

function renderSciFiBeacon() {
  const buf = alloc(2.7)
  let car = 0
  let mod = 0
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    const pulse = 0.55 + 0.45 * Math.sin(2 * Math.PI * 1.6 * t)
    const fMod = 6 + 10 * pulse
    mod += (2 * Math.PI * fMod) / SAMPLE_RATE
    const fCar = 520 + 80 * Math.sin(2 * Math.PI * 0.4 * t)
    car += (2 * Math.PI * fCar) / SAMPLE_RATE
    const fm = sine(car + 2.4 * sine(mod))
    const air = 0.12 * sine(2 * Math.PI * 1560 * t) * pulse
    const e = envADSR(t, 2.7, 0.05, 0.2, 0.85, 0.3)
    addStereo(buf, i, (fm * 0.5 + air) * e, Math.sin(t * 1.7) * 0.45)
  }
  normalize(buf, 0.82)
  fadeEdges(buf, 18)
  return buf
}

function pianoTone(t, freq, dur) {
  if (t < 0 || t > dur) return 0
  const e = envADSR(t, dur, 0.006, 0.18, 0.28, 0.7) * expDecay(t, 0.9)
  const inharm = 1 + 0.0004 * freq
  let s = 0
  s += 1.0 * sine(2 * Math.PI * freq * t)
  s += 0.42 * sine(2 * Math.PI * freq * 2 * inharm * t) * expDecay(t, 0.45)
  s += 0.18 * sine(2 * Math.PI * freq * 3 * inharm * t) * expDecay(t, 0.28)
  s += 0.08 * sine(2 * Math.PI * freq * 4.02 * t) * expDecay(t, 0.18)
  const hammer = t < 0.012 ? (1 - t / 0.012) * 0.12 * sine(2 * Math.PI * freq * 6 * t) : 0
  return (s + hammer) * e
}

function renderSoftPiano() {
  const buf = alloc(3.4)
  const chord = [
    { t: 0.0, n: 60, d: 3.1, pan: -0.15 },
    { t: 0.04, n: 64, d: 3.0, pan: 0.05 },
    { t: 0.08, n: 67, d: 2.9, pan: 0.2 },
    { t: 0.55, n: 72, d: 2.5, pan: 0.0 },
    { t: 1.15, n: 71, d: 2.0, pan: -0.1 },
    { t: 1.7, n: 67, d: 1.6, pan: 0.12 },
  ]
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    for (const c of chord) {
      addStereo(buf, i, pianoTone(t - c.t, midi(c.n), c.d) * 0.28, c.pan)
    }
  }
  normalize(buf, 0.8)
  fadeEdges(buf, 20)
  return buf
}

function renderClassicBell() {
  const buf = alloc(3.1)
  const hits = [0.0, 0.85, 1.7]
  const partials = [
    { r: 0.5, a: 0.35, tau: 1.8 },
    { r: 1.0, a: 1.0, tau: 1.5 },
    { r: 1.19, a: 0.4, tau: 1.1 },
    { r: 1.56, a: 0.28, tau: 0.9 },
    { r: 2.0, a: 0.22, tau: 0.7 },
    { r: 2.51, a: 0.12, tau: 0.5 },
    { r: 3.01, a: 0.08, tau: 0.35 },
  ]
  const f0 = 660
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    let s = 0
    for (const h of hits) {
      const lt = t - h
      if (lt < 0) continue
      const strike = envADSR(lt, 1.3, 0.002, 0.04, 0.5, 0.6)
      for (const p of partials) {
        s += p.a * sine(2 * Math.PI * f0 * p.r * lt) * expDecay(lt, p.tau) * strike
      }
    }
    addStereo(buf, i, s * 0.22, 0.05)
  }
  normalize(buf, 0.84)
  fadeEdges(buf, 16)
  return buf
}

function renderZenGong() {
  const buf = alloc(4.0)
  const partials = [
    { r: 1.0, a: 1.0, tau: 2.6 },
    { r: 1.47, a: 0.55, tau: 2.1 },
    { r: 1.81, a: 0.4, tau: 1.7 },
    { r: 2.13, a: 0.28, tau: 1.3 },
    { r: 2.71, a: 0.18, tau: 1.0 },
    { r: 3.16, a: 0.12, tau: 0.75 },
    { r: 4.07, a: 0.08, tau: 0.5 },
  ]
  const f0 = 146
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SAMPLE_RATE
    const strike = envADSR(t, 3.9, 0.004, 0.08, 0.55, 1.4)
    let s = 0
    for (const p of partials) {
      const wobble = 1 + 0.002 * Math.sin(2 * Math.PI * 0.7 * t + p.r)
      s += p.a * sine(2 * Math.PI * f0 * p.r * wobble * t) * expDecay(t, p.tau)
    }
    const bloom = 0.08 * sine(2 * Math.PI * 73 * t) * expDecay(t, 2.8)
    addStereo(buf, i, (s * strike + bloom) * 0.3, Math.sin(t * 0.6) * 0.2)
  }
  normalize(buf, 0.85)
  fadeEdges(buf, 24)
  return buf
}

const PACK = [
  ['gentle-chime.wav', renderGentleChime],
  ['crystal-bell.wav', renderCrystalBell],
  ['digital-alarm.wav', renderDigitalAlarm],
  ['radar-pulse.wav', renderRadarPulse],
  ['urgent-siren.wav', renderUrgentSiren],
  ['tactical-alert.wav', renderTacticalAlert],
  ['sci-fi-beacon.wav', renderSciFiBeacon],
  ['soft-piano.wav', renderSoftPiano],
  ['classic-bell.wav', renderClassicBell],
  ['zen-gong.wav', renderZenGong],
]

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.mkdirSync(PUBLIC_DIR, { recursive: true })
for (const [name, render] of PACK) {
  const buf = render()
  const dest = path.join(OUT_DIR, name)
  writeWav(dest, buf.left, buf.right)
  fs.copyFileSync(dest, path.join(PUBLIC_DIR, name))
  const stat = fs.statSync(dest)
  console.log(`wrote ${name} (${stat.size} bytes)`)
}
console.log(`Sound pack ready: ${PACK.length} files in ${OUT_DIR}`)
