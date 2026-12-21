#!/usr/bin/env node
/**
 * Raster logo, tray icon, Windows ICO and NSIS BMP artwork for ChronoPulse.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const ASSETS = path.join(ROOT, 'assets')
const BUILD = path.join(ROOT, 'build')

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const t = Buffer.from(type)
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const crcBuf = Buffer.concat([t, data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(crcBuf))
  return Buffer.concat([len, t, data, crc])
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

function encodeBmp(width, height, rgb) {
  const rowStride = Math.ceil((width * 3) / 4) * 4
  const pixelSize = rowStride * height
  const buf = Buffer.alloc(54 + pixelSize)
  buf.write('BM', 0)
  buf.writeUInt32LE(54 + pixelSize, 2)
  buf.writeUInt32LE(54, 10)
  buf.writeUInt32LE(40, 14)
  buf.writeInt32LE(width, 18)
  buf.writeInt32LE(height, 22)
  buf.writeUInt16LE(1, 26)
  buf.writeUInt16LE(24, 28)
  buf.writeUInt32LE(pixelSize, 34)
  for (let y = 0; y < height; y += 1) {
    const srcY = height - 1 - y
    for (let x = 0; x < width; x += 1) {
      const si = (srcY * width + x) * 3
      const di = 54 + y * rowStride + x * 3
      buf[di] = rgb[si + 2]
      buf[di + 1] = rgb[si + 1]
      buf[di + 2] = rgb[si]
    }
  }
  return buf
}

function encodeIco(pngs) {
  const count = pngs.length
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(count, 4)
  const entries = []
  let offset = 6 + count * 16
  for (const img of pngs) {
    const e = Buffer.alloc(16)
    e[0] = img.size >= 256 ? 0 : img.size
    e[1] = img.size >= 256 ? 0 : img.size
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(img.png.length, 8)
    e.writeUInt32LE(offset, 12)
    entries.push(e)
    offset += img.png.length
  }
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.png)])
}

function clamp(x, a, b) {
  return Math.min(b, Math.max(a, x))
}

function mix(a, b, t) {
  return a + (b - a) * t
}

function setPx(rgba, w, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= w || y >= w) return
  const i = (y * w + x) * 4
  if (i < 0 || i + 3 >= rgba.length) return
  const srcA = a / 255
  const dstA = rgba[i + 3] / 255
  const outA = srcA + dstA * (1 - srcA)
  if (outA <= 0) return
  rgba[i] = Math.round((r * srcA + rgba[i] * dstA * (1 - srcA)) / outA)
  rgba[i + 1] = Math.round((g * srcA + rgba[i + 1] * dstA * (1 - srcA)) / outA)
  rgba[i + 2] = Math.round((b * srcA + rgba[i + 2] * dstA * (1 - srcA)) / outA)
  rgba[i + 3] = Math.round(outA * 255)
}

function drawLogo(size, { transparent = false, tray = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4)
  const cx = (size - 1) / 2
  const cy = (size - 1) / 2
  const radius = size * (tray ? 0.46 : 0.48)

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - cx
      const dy = y - cy
      const d = Math.hypot(dx, dy)
      const nx = x / size
      const ny = y / size
      if (!transparent) {
        const bg = [
          Math.round(mix(8, 18, ny) + 10 * nx),
          Math.round(mix(10, 8, nx)),
          Math.round(mix(22, 36, 1 - ny)),
        ]
        const vignette = clamp(1 - d / (size * 0.72), 0, 1)
        setPx(rgba, size, x, y, bg[0] * vignette + 4, bg[1] * vignette + 6, bg[2] * vignette + 12, 255)
      }

      const ring = Math.abs(d - radius * 0.78)
      if (ring < size * 0.035) {
        const glow = 1 - ring / (size * 0.035)
        setPx(rgba, size, x, y, 40, 230, 255, Math.round(220 * glow))
      }
      const ring2 = Math.abs(d - radius * 0.58)
      if (ring2 < size * 0.02) {
        const glow = 1 - ring2 / (size * 0.02)
        setPx(rgba, size, x, y, 168, 85, 255, Math.round(180 * glow))
      }

      const ang = Math.atan2(dy, dx)
      for (let t = 0; t < 12; t += 1) {
        const a = -Math.PI / 2 + (t * Math.PI) / 6
        const tx = cx + Math.cos(a) * radius * 0.78
        const ty = cy + Math.sin(a) * radius * 0.78
        const td = Math.hypot(x - tx, y - ty)
        if (td < size * 0.018) setPx(rgba, size, x, y, 220, 250, 255, 230)
      }

      // clock hands
      const hand = (angle, length, thickness, color) => {
        const hx = Math.cos(angle)
        const hy = Math.sin(angle)
        const proj = dx * hx + dy * hy
        const perp = Math.abs(-dx * hy + dy * hx)
        if (proj > 0 && proj < length && perp < thickness) {
          setPx(rgba, size, x, y, color[0], color[1], color[2], 240)
        }
      }
      hand(-Math.PI / 2 + 0.4, radius * 0.42, size * 0.018, [90, 240, 255])
      hand(0.15, radius * 0.3, size * 0.022, [210, 160, 255])

      if (d < size * 0.045) setPx(rgba, size, x, y, 255, 255, 255, 255)

      // pulse wave
      const waveY = cy + radius * 0.18
      const wave = Math.sin((x / size) * Math.PI * 4) * size * 0.04
      if (Math.abs(y - (waveY + wave)) < size * 0.012 && d < radius * 0.7) {
        setPx(rgba, size, x, y, 255, 80, 160, 200)
      }

      if (tray && d > radius) {
        const i = (y * size + x) * 4
        rgba[i + 3] = 0
      }
    }
  }
  return rgba
}

function rgbaToRgbOn(bg, rgba, w, h) {
  const rgb = Buffer.alloc(w * h * 3)
  for (let i = 0, p = 0; i < rgba.length; i += 4, p += 3) {
    const a = rgba[i + 3] / 255
    rgb[p] = Math.round(rgba[i] * a + bg[0] * (1 - a))
    rgb[p + 1] = Math.round(rgba[i + 1] * a + bg[1] * (1 - a))
    rgb[p + 2] = Math.round(rgba[i + 2] * a + bg[2] * (1 - a))
  }
  return rgb
}

function paintSidebar() {
  const w = 164
  const h = 314
  const rgb = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 3
      const t = y / h
      rgb[i] = Math.round(mix(8, 22, t))
      rgb[i + 1] = Math.round(mix(10, 8, x / w))
      rgb[i + 2] = Math.round(mix(28, 48, 1 - t))
      const cx = 82
      const cy = 92
      const d = Math.hypot(x - cx, y - cy)
      if (Math.abs(d - 46) < 2.2) {
        rgb[i] = 50
        rgb[i + 1] = 230
        rgb[i + 2] = 255
      }
      if (Math.abs(d - 32) < 1.6) {
        rgb[i] = 176
        rgb[i + 1] = 92
        rgb[i + 2] = 255
      }
      if (d < 5) {
        rgb[i] = 255
        rgb[i + 1] = 255
        rgb[i + 2] = 255
      }
    }
  }
  // wordmark bars
  for (let y = 168; y < 176; y += 1) {
    for (let x = 28; x < 136; x += 1) {
      const i = (y * w + x) * 3
      rgb[i] = 80
      rgb[i + 1] = 230
      rgb[i + 2] = 255
    }
  }
  for (let y = 188; y < 194; y += 1) {
    for (let x = 40; x < 124; x += 1) {
      const i = (y * w + x) * 3
      rgb[i] = 170
      rgb[i + 1] = 120
      rgb[i + 2] = 255
    }
  }
  return rgb
}

function paintHeader() {
  const w = 150
  const h = 57
  const rgb = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 3
      rgb[i] = 10
      rgb[i + 1] = 12
      rgb[i + 2] = 24
      const d = Math.hypot(x - 28, y - 28)
      if (Math.abs(d - 16) < 1.6) {
        rgb[i] = 50
        rgb[i + 1] = 230
        rgb[i + 2] = 255
      }
      if (d < 3) {
        rgb[i] = 255
        rgb[i + 1] = 255
        rgb[i + 2] = 255
      }
      if (x > 52 && x < 140 && y > 22 && y < 28) {
        rgb[i] = 90
        rgb[i + 1] = 220
        rgb[i + 2] = 255
      }
      if (x > 52 && x < 118 && y > 32 && y < 36) {
        rgb[i] = 170
        rgb[i + 1] = 110
        rgb[i + 2] = 255
      }
    }
  }
  return rgb
}

const LOGO_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img" aria-label="ChronoPulse">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="70%">
      <stop offset="0%" stop-color="#1a1430"/>
      <stop offset="100%" stop-color="#070812"/>
    </radialGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#3cf0ff"/>
      <stop offset="100%" stop-color="#b56bff"/>
    </linearGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="256" height="256" rx="56" fill="url(#bg)"/>
  <circle cx="128" cy="128" r="86" fill="none" stroke="url(#ring)" stroke-width="8" filter="url(#glow)"/>
  <circle cx="128" cy="128" r="62" fill="none" stroke="#b56bff" stroke-width="3" opacity="0.85"/>
  <g stroke="#d9fbff" stroke-width="3" stroke-linecap="round">
    <line x1="128" y1="48" x2="128" y2="58"/>
    <line x1="128" y1="198" x2="128" y2="208"/>
    <line x1="48" y1="128" x2="58" y2="128"/>
    <line x1="198" y1="128" x2="208" y2="128"/>
  </g>
  <line x1="128" y1="128" x2="128" y2="78" stroke="#5cf2ff" stroke-width="6" stroke-linecap="round"/>
  <line x1="128" y1="128" x2="168" y2="142" stroke="#d2a6ff" stroke-width="6" stroke-linecap="round"/>
  <circle cx="128" cy="128" r="7" fill="#ffffff"/>
  <path d="M62 156 C 86 132, 104 176, 128 150 S 170 128, 194 154" fill="none" stroke="#ff4fa3" stroke-width="4" stroke-linecap="round" filter="url(#glow)"/>
</svg>
`

fs.mkdirSync(ASSETS, { recursive: true })
fs.mkdirSync(BUILD, { recursive: true })
fs.mkdirSync(path.join(ASSETS, 'sounds'), { recursive: true })
fs.writeFileSync(path.join(ASSETS, 'logo.svg'), LOGO_SVG)

const tray = drawLogo(32, { transparent: true, tray: true })
fs.writeFileSync(path.join(ASSETS, 'tray-icon.png'), encodePng(32, 32, tray))

const sizes = [16, 24, 32, 48, 64, 128, 256]
const pngs = sizes.map((size) => {
  const rgba = drawLogo(size)
  const png = encodePng(size, size, rgba)
  if (size === 256) fs.writeFileSync(path.join(BUILD, 'icon.png'), png)
  return { size, png }
})
fs.writeFileSync(path.join(BUILD, 'icon.ico'), encodeIco(pngs))
fs.writeFileSync(path.join(BUILD, 'installerSidebar.bmp'), encodeBmp(164, 314, paintSidebar()))
fs.writeFileSync(path.join(BUILD, 'installerHeader.bmp'), encodeBmp(150, 57, paintHeader()))

const publicDir = path.join(ROOT, 'public')
fs.mkdirSync(publicDir, { recursive: true })
fs.copyFileSync(path.join(ASSETS, 'logo.svg'), path.join(publicDir, 'logo.svg'))
fs.copyFileSync(path.join(ASSETS, 'tray-icon.png'), path.join(publicDir, 'tray-icon.png'))

console.log('Generated logo.svg, tray-icon.png, icon.ico, installer BMPs')
