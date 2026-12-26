/**
 * NUTRIX — Auditoria automatizada de enquadramento mobile (responsividade real).
 *
 * Abre o app em navegador Chromium (Microsoft Edge ou Google Chrome instalados no sistema,
 * sem baixar navegadores) em 3 viewports de celular, percorre as páginas públicas e
 * autenticadas e falha se algum elemento visível estourar a largura da tela (fora de
 * contêineres com rolagem horizontal intencional).
 *
 * Uso (servidor rodando em http://localhost:3000):
 *   npm run verify:mobile
 * Opcional: E2E_BASE_URL=https://seu-app.onrender.com npm run verify:mobile
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const SHOTS_DIR = path.join(process.cwd(), '.tmp-work', 'mobile-audit')
// IP sintético único por execução para isolar o rate limit de cadastro entre rodadas
const RUN_IP = `10.${(Date.now() % 240) + 2}.${Math.floor(Date.now() / 240) % 240}.9`
const API_HEADERS = { Origin: BASE, 'X-Forwarded-For': RUN_IP }

const DEVICES = [
  { name: 'iPhone 14 (390x844)', width: 390, height: 844, primary: true },
  { name: 'Android compacto (360x740)', width: 360, height: 740 },
  { name: 'Tela pequena (320x568)', width: 320, height: 568 },
]

const AUTH_PAGES = [
  ['/dashboard', 'Dashboard'],
  ['/diario', 'Diário'],
  ['/plano', 'Plano'],
  ['/scanner', 'Scanner'],
  ['/alimentos', 'Alimentos'],
  ['/assistente', 'Assistente'],
  ['/evolucao', 'Evolução'],
  ['/perfil', 'Perfil'],
  ['/admin', 'Admin'],
]

const SCREENSHOT_PAGES = new Set(['/dashboard', '/diario', '/plano', '/scanner', '/alimentos', '/admin'])

async function launchBrowser() {
  const candidates = [
    { channel: 'msedge', label: 'Microsoft Edge' },
    { channel: 'chrome', label: 'Google Chrome' },
  ]
  const errors = []
  for (const c of candidates) {
    try {
      const browser = await chromium.launch({ channel: c.channel, headless: true })
      console.log(`Navegador: ${c.label} (headless)\n`)
      return browser
    } catch (e) {
      errors.push(`${c.channel}: ${String(e.message || e).split('\n')[0]}`)
    }
  }
  throw new Error(`Não foi possível iniciar Edge/Chrome para a auditoria mobile:\n${errors.join('\n')}`)
}

/** Mede estouro horizontal e lista os elementos culpados (ignorando áreas com scroll horizontal intencional). */
async function auditViewport(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const doc = document.documentElement
    const offenders = []
    const seen = new Set()

    const insideScrollContainer = (el) => {
      let p = el.parentElement
      while (p && p !== document.body && p !== doc) {
        const cs = getComputedStyle(p)
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowX)) return true
        p = p.parentElement
      }
      return false
    }

    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      if (r.right <= vw + 1 && r.left >= -1) continue
      if (insideScrollContainer(el)) continue
      const key = `${el.tagName}.${String(el.className).slice(0, 60)}@${Math.round(r.left)}-${Math.round(r.right)}`
      if (seen.has(key)) continue
      seen.add(key)
      offenders.push({
        tag: el.tagName.toLowerCase(),
        cls: String(el.className || '').slice(0, 110),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 48),
        left: Math.round(r.left),
        right: Math.round(r.right),
        width: Math.round(r.width),
      })
    }
    offenders.sort((a, b) => b.right - a.right)

    // Barra de navegação inferior (mobile) deve estar visível e dentro da tela
    const nav = document.querySelector('nav.fixed.bottom-0')
    let bottomNav = null
    if (nav) {
      const nr = nav.getBoundingClientRect()
      const main = document.querySelector('main')
      const mainPb = main ? parseFloat(getComputedStyle(main).paddingBottom) : 0
      bottomNav = {
        visible: nr.height > 20 && nr.bottom <= vh + 1 && nr.top >= 0,
        height: Math.round(nr.height),
        top: Math.round(nr.top),
        mainPaddingBottom: Math.round(mainPb),
        contentClearsNav: mainPb >= nr.height - 4,
      }
    }

    return {
      vw,
      vh,
      docScrollWidth: doc.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      offenders: offenders.slice(0, 8),
      bottomNav,
    }
  })
}

const results = []
function record(device, pageName, res, extraNote = '') {
  const ok = res.offenders.length === 0
  results.push({ device: device.name, page: pageName, ok, overflowCount: res.offenders.length, offenders: res.offenders, extraNote })
  const status = ok ? 'PASS' : 'FAIL'
  console.log(`  ${status}  ${pageName.padEnd(12)} largura=${res.vw}px  estouros=${res.offenders.length}${extraNote ? '  ' + extraNote : ''}`)
  if (!ok) {
    for (const o of res.offenders.slice(0, 4)) {
      console.log(`        -> <${o.tag}> [${o.left}..${o.right}] w=${o.width} "${o.text}" class="${o.cls}"`)
    }
  }
}

async function settle(page) {
  await page.waitForLoadState('domcontentloaded').catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
  await page.waitForTimeout(900)
}

async function main() {
  console.log('\n=== NUTRIX — AUDITORIA MOBILE (enquadramento automático) ===\n')
  const health = await fetch(`${BASE}/api/health`).catch(() => null)
  if (!health || !health.ok) {
    console.error(`Servidor não respondeu em ${BASE}/api/health. Inicie o servidor (npm start) e rode novamente.`)
    process.exit(1)
  }
  fs.mkdirSync(SHOTS_DIR, { recursive: true })
  const browser = await launchBrowser()

  const ts = Date.now()
  const email = `mobile.audit.${ts}@nutrix.test`
  const password = 'SenhaMobile123'
  let cookies = []

  try {
    for (const device of DEVICES) {
      console.log(`\n--- ${device.name} ---`)
      const context = await browser.newContext({
        viewport: { width: device.width, height: device.height },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        locale: 'pt-BR',
      })
      if (cookies.length) await context.addCookies(cookies)
      const page = await context.newPage()

      // 1) Landing page (pública)
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
      await settle(page)
      const landing = await auditViewport(page)
      record(device, '/ (landing)', landing)
      if (device.primary) await page.screenshot({ path: path.join(SHOTS_DIR, 'landing.png') })

      if (device.primary) {
        // 2) Cadastro real via API (mesmas regras de sessão/cookie do navegador) e auditoria do onboarding
        const reg = await context.request.post(`${BASE}/api/auth/register`, {
          data: { name: 'Auditoria Mobile', email, password, lgpdConsent: true },
          headers: API_HEADERS,
        })
        if (reg.status() !== 200) throw new Error(`Falha ao cadastrar usuário de auditoria: HTTP ${reg.status()} ${await reg.text()}`)

        await page.goto(`${BASE}/onboarding`, { waitUntil: 'domcontentloaded' })
        await settle(page)
        const onb = await auditViewport(page)
        record(device, '/onboarding', onb)
        await page.screenshot({ path: path.join(SHOTS_DIR, 'onboarding.png') })

        const onboard = await context.request.post(`${BASE}/api/profile/onboarding`, {
          data: {
            fullName: 'Auditoria Mobile', age: 30, sex: 'male', heightCm: 180, weightKg: 80,
            sport: 'Musculação', weeklyWorkouts: 5, avgWorkoutDurationMin: 60, intensity: 'moderate',
            objective: 'hypertrophy', allergies: [], mealsPerDay: 4, nonExerciseActivity: 'light', lgpdConsent: true,
          },
          headers: API_HEADERS,
        })
        if (onboard.status() !== 200) throw new Error(`Falha no onboarding de auditoria: HTTP ${onboard.status()} ${await onboard.text()}`)

        // Gera um plano diário e um registro no diário para as telas terem conteúdo real
        await context.request.post(`${BASE}/api/planner/generate`, {
          data: { scope: 'daily', name: 'Plano Auditoria Mobile' },
          headers: API_HEADERS,
        })
        cookies = await context.cookies()
      }

      // 3) Páginas autenticadas
      for (const [route, label] of AUTH_PAGES) {
        await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' })
        await settle(page)
        const res = await auditViewport(page)
        let note = ''
        if (route === '/dashboard' && res.bottomNav) {
          note = `bottomNav=${res.bottomNav.visible ? 'ok' : 'FALHA'} (${res.bottomNav.height}px, main pb=${res.bottomNav.mainPaddingBottom}px)`
          if (!res.bottomNav.visible || !res.bottomNav.contentClearsNav) {
            res.offenders.push({ tag: 'nav', cls: 'bottom-nav', text: 'Barra inferior encoberta ou conteúdo sem folga', left: 0, right: 0, width: 0 })
          }
        }
        record(device, label, res, note)
        if (device.primary && SCREENSHOT_PAGES.has(route)) {
          await page.screenshot({ path: path.join(SHOTS_DIR, `${route.slice(1)}.png`) })
        }
      }

      await context.close()
    }
  } finally {
    // 4) Limpeza LGPD do usuário de auditoria
    if (cookies.length) {
      const ctx = await browser.newContext()
      await ctx.addCookies(cookies)
      const del = await ctx.request.post(`${BASE}/api/lgpd/delete`, {
        data: { password, confirmText: 'EXCLUIR' },
        headers: API_HEADERS,
      })
      console.log(`\nLimpeza do usuário de auditoria (LGPD): HTTP ${del.status()}`)
      await ctx.close()
    }
    await browser.close()
  }

  const passed = results.filter((r) => r.ok).length
  const failed = results.length - passed
  console.log(`\n=== RESULTADO MOBILE: ${passed} passaram, ${failed} falharam ===`)
  if (fs.existsSync(SHOTS_DIR)) console.log(`Capturas de tela: ${SHOTS_DIR}`)
  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error('\nErro na auditoria mobile:', err)
  process.exit(1)
})
