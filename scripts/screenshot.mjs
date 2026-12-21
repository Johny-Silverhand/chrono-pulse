import { createServer } from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dist = path.resolve(__dirname, '../dist')
const outDir = '/opt/cursor/artifacts'
fs.mkdirSync(outDir, { recursive: true })

const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.json': 'application/json',
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  let filePath = path.join(dist, decodeURIComponent(url.pathname))
  if (url.pathname === '/') filePath = path.join(dist, 'index.html')
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404)
    res.end('not found')
    return
  }
  res.writeHead(200, { 'content-type': mime[path.extname(filePath)] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
})

await new Promise((resolve) => server.listen(4179, '127.0.0.1', resolve))

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
await page.goto('http://127.0.0.1:4179/index.html', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.brand h1')
await page.waitForTimeout(800)
await page.screenshot({ path: path.join(outDir, 'chronopulse-main.png'), fullPage: false })

const alarm = await browser.newPage({ viewport: { width: 520, height: 640 } })
await alarm.goto('http://127.0.0.1:4179/alarm.html', { waitUntil: 'domcontentloaded' })
await alarm.waitForSelector('.alarm-card h1')
await alarm.waitForTimeout(800)
await alarm.screenshot({ path: path.join(outDir, 'chronopulse-alarm.png'), fullPage: false })

await browser.close()
server.close()
console.log('Screenshots saved to', outDir)
