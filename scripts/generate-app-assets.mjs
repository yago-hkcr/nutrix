/**
 * Gera os assets nativos do app Android (ícone, ícone adaptativo e splash) a partir da marca NUTRIX.
 * Uso: node scripts/generate-app-assets.mjs && npx capacitor-assets generate --android
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const root = process.cwd()
const outDir = path.join(root, 'assets')
fs.mkdirSync(outDir, { recursive: true })

const markSvg = fs.readFileSync(path.join(root, 'public/icons/icon.svg'), 'utf8')
const BG = '#060809'
const LIME = '#D6FF3F'

function markAt(size, x, y, total) {
  return `<g transform="translate(${x} ${y}) scale(${size / 512})">${markSvg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g>`
}

function page(html, width, height) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${BG};overflow:hidden}*{box-sizing:border-box}</style></head><body style="width:${width}px;height:${height}px">${html}</body></html>`
}

const jobs = []

// Ícone legado (quadrado escuro com a marca)
{
  const S = 1024
  const M = 720
  const html = page(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${markAt(M, (S - M) / 2, (S - M) / 2, S)}</svg>`,
    S,
    S,
  )
  jobs.push({ file: 'icon-only.png', html, width: S, height: S, opaque: true })
}

// Ícone adaptativo Android — frente (transparente, dentro da zona segura) e fundo
{
  const S = 1024
  const M = 560
  const html = page(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${markAt(M, (S - M) / 2, (S - M) / 2, S)}</svg>`,
    S,
    S,
  )
  jobs.push({ file: 'icon-foreground.png', html, width: S, height: S, opaque: false })
}
{
  const S = 1024
  const html = page(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><rect width="${S}" height="${S}" fill="${BG}"/></svg>`,
    S,
    S,
  )
  jobs.push({ file: 'icon-background.png', html, width: S, height: S, opaque: true })
}

// Splash (retrato e paisagem usam o mesmo quadrado central; o Android recorta com CENTER_CROP)
function splashHtml() {
  const S = 2732
  const M = 560
  return `<!doctype html><html><head><meta charset="utf-8">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet">
  <style>
    html,body{margin:0;padding:0;background:radial-gradient(circle at 50% 38%, #101a10 0%, ${BG} 55%);width:${S}px;height:${S}px;overflow:hidden}
    .wrap{width:${S}px;height:${S}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:64px}
    .word{font-family:'Space Grotesk',sans-serif;font-weight:700;font-size:150px;letter-spacing:14px;color:#F4F7EE;line-height:1}
    .sub{font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:44px;letter-spacing:22px;color:${LIME};opacity:.9}
  </style></head><body><div class="wrap">
    <svg xmlns="http://www.w3.org/2000/svg" width="${M}" height="${M}" viewBox="0 0 ${M} ${M}">${markAt(M, 0, 0, M)}</svg>
    <div class="word">NUTRIX</div>
    <div class="sub">SPORTS NUTRITION</div>
  </div></body></html>`
}
jobs.push({ file: 'splash.png', html: splashHtml(), width: 2732, height: 2732, opaque: true, font: true })
jobs.push({ file: 'splash-dark.png', html: splashHtml(), width: 2732, height: 2732, opaque: true, font: true })

let browser
for (const channel of ['msedge', 'chrome']) {
  try {
    browser = await chromium.launch({ channel, headless: true })
    break
  } catch {}
}
if (!browser) throw new Error('Sem Edge/Chrome para gerar os assets')

for (const job of jobs) {
  const p = await browser.newPage({ viewport: { width: job.width, height: job.height }, deviceScaleFactor: 1 })
  await p.setContent(job.html, { waitUntil: job.font ? 'networkidle' : 'load' })
  if (job.font) await p.evaluate(() => document.fonts.ready).catch(() => {})
  await p.waitForTimeout(job.font ? 300 : 50)
  const out = path.join(outDir, job.file)
  await p.screenshot({ path: out, omitBackground: !job.opaque })
  await p.close()
  console.log('gerado', out)
}
await browser.close()
