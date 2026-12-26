/**
 * Gera os ícones PNG do PWA (192 e 512) a partir de public/icons/icon.svg usando Edge/Chrome headless.
 * Uso: node scripts/generate-icons.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const root = process.cwd()
const svg = fs.readFileSync(path.join(root, 'public/icons/icon.svg'), 'utf8')
const sizes = [192, 512]

let browser
for (const channel of ['msedge', 'chrome']) {
  try {
    browser = await chromium.launch({ channel, headless: true })
    break
  } catch {}
}
if (!browser) throw new Error('Sem Edge/Chrome para gerar os ícones')

const page = await browser.newPage()
for (const size of sizes) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`,
  )
  const out = path.join(root, `public/icons/icon-${size}.png`)
  await page.screenshot({ path: out, omitBackground: true })
  console.log('gerado', out)
}
await browser.close()
