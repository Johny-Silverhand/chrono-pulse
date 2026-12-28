import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8')
}

describe('sound preview wiring', () => {
  it('exposes preview and stop listeners from the main window preload', () => {
    const preload = read('electron/preload.ts')
    expect(preload).toContain("ipcRenderer.on('sound:preview'")
    expect(preload).toContain("ipcRenderer.on('sound:stop'")
    expect(preload).toContain('onSoundPreview')
    expect(preload).toContain('onSoundStop')
  })

  it('plays the preview payload in the main renderer and offers default for custom sounds', () => {
    const app = read('src/App.tsx')
    expect(app).toContain('api.onSoundPreview')
    expect(app).toContain('playPreviewSound')
    expect(app).toContain('api.onSoundStop')
    expect(app).toContain('data.customSounds.map')
    expect(app).toMatch(/customSounds\.map[\s\S]*По умолчанию/)
  })
})
