/**
 * NUTRIX — Auditoria visual (capturas de tela desktop + mobile de todas as telas).
 * Cria um usuário temporário com dados reais via API, captura as páginas e remove o usuário via LGPD.
 * Uso: node scripts/ui-audit.mjs [--mobile-only] [--desktop-only]
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const OUT = path.join(process.cwd(), '.tmp-work', 'ui-audit')
const RUN_IP = `10.${(Date.now() % 200) + 10}.${Math.floor(Date.now() / 200) % 200}.11`
const HEADERS = { Origin: BASE, 'X-Forwarded-For': RUN_IP }

const args = new Set(process.argv.slice(2))
const DO_DESKTOP = !args.has('--mobile-only')
const DO_MOBILE = !args.has('--desktop-only')

function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function daysAgo(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return localDateStr(d)
}
const TODAY = localDateStr()

const DESKTOP_PAGES = [
  ['/dashboard', 'dashboard'],
  ['/diario', 'diario'],
  ['/plano', 'plano'],
  ['/scanner', 'scanner'],
  ['/alimentos', 'alimentos'],
  ['/assistente', 'assistente'],
  ['/evolucao', 'evolucao'],
  ['/perfil', 'perfil'],
  ['/admin', 'admin'],
]

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: true })
    } catch (e) {
      console.log(`falha ${channel}: ${String(e.message || e).split('\n')[0]}`)
    }
  }
  throw new Error('Sem Edge/Chrome para o audit visual')
}

async function settle(page) {
  await page.waitForLoadState('domcontentloaded').catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
  await page.waitForTimeout(800)
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await launch()

  // 1) Landing pública (contexto anônimo, antes de qualquer login)
  const anon = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' })
  const ap = await anon.newPage()
  await ap.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await settle(ap)
  await ap.screenshot({ path: path.join(OUT, 'landing-desktop.png'), fullPage: true })
  await ap.screenshot({ path: path.join(OUT, 'landing-hero-desktop.png') })
  console.log('desktop / (anônimo)')
  if (DO_MOBILE) {
    const am = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR' })
    const amp = await am.newPage()
    await amp.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
    await settle(amp)
    await amp.screenshot({ path: path.join(OUT, 'landing-mobile.png'), fullPage: true })
    await am.close()
    console.log('mobile / (anônimo)')
  }
  await anon.close()

  const ts = Date.now()
  const email = `ui.audit.${ts}@nutrix.test`
  const password = 'SenhaAudit123'
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' })
  const api = ctx.request

  const reg = await api.post(`${BASE}/api/auth/register`, { data: { name: 'Lucas Andrade', email, password, lgpdConsent: true }, headers: HEADERS })
  if (reg.status() !== 200) throw new Error(`register ${reg.status()} ${await reg.text()}`)

  // Captura onboarding antes de completar
  const page = await ctx.newPage()
  await page.goto(`${BASE}/onboarding`, { waitUntil: 'domcontentloaded' })
  await settle(page)
  await page.screenshot({ path: path.join(OUT, 'onboarding-desktop.png'), fullPage: true })

  const onb = await api.post(`${BASE}/api/profile/onboarding`, {
    data: {
      fullName: 'Lucas Andrade', age: 28, sex: 'male', heightCm: 178, weightKg: 82, bodyFatPct: 16,
      sport: 'Musculação', weeklyWorkouts: 5, avgWorkoutDurationMin: 70, intensity: 'high',
      objective: 'hypertrophy', allergies: [], mealsPerDay: 4, nonExerciseActivity: 'moderate', lgpdConsent: true,
    },
    headers: HEADERS,
  })
  if (onb.status() !== 200) throw new Error(`onboarding ${onb.status()} ${await onb.text()}`)

  // Medições ao longo de 5 semanas
  const weights = [84.2, 83.6, 83.1, 82.6, 82.0]
  for (let i = 0; i < weights.length; i++) {
    await api.post(`${BASE}/api/body-measurements`, { data: { weightKg: weights[i], bodyFatPct: 17.5 - i * 0.35, measuredAt: daysAgo((weights.length - 1 - i) * 7) }, headers: HEADERS })
  }

  // Plano semanal + aplica ao diário
  const plan = await api.post(`${BASE}/api/planner/generate`, { data: { scope: 'weekly', objective: 'hypertrophy' }, headers: HEADERS })
  const planJson = await plan.json().catch(() => ({}))
  if (planJson?.plan?.id) {
    await api.post(`${BASE}/api/planner/${planJson.plan.id}`, { data: { date: TODAY, dayOfWeek: 1 }, headers: HEADERS })
  }

  // Diário de alguns dias
  const search = await api.get(`${BASE}/api/foods/search?q=arroz%20cozido`, { headers: HEADERS })
  const food = (await search.json())?.local?.[0]
  if (food?.id) {
    for (let d = 1; d <= 5; d++) {
      const date = daysAgo(d)
      await api.post(`${BASE}/api/diary`, { data: { entryDate: date, mealType: 'lunch', items: [{ foodId: food.id, quantityG: 180 }] }, headers: HEADERS })
      await api.post(`${BASE}/api/diary`, { data: { entryDate: date, mealType: 'dinner', items: [{ foodId: food.id, quantityG: 120 }] }, headers: HEADERS })
    }
  }
  await api.post(`${BASE}/api/water`, { data: { amountMl: 1200, logDate: TODAY }, headers: HEADERS })
  await api.post(`${BASE}/api/training`, { data: { modality: 'Musculação', durationMin: 70, intensity: 'high', sessionDate: TODAY }, headers: HEADERS })
  await api.post(`${BASE}/api/recipes`, { data: { name: 'Frango com batata-doce', servings: 2, ingredients: food?.id ? [{ foodId: food.id, quantityG: 300 }] : [] }, headers: HEADERS }).catch(() => {})

  for (const [route, name] of DESKTOP_PAGES) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' })
    await settle(page)
    await page.waitForTimeout(600)
    await page.screenshot({ path: path.join(OUT, `${name}-desktop.png`), fullPage: true })
    console.log('desktop', route)
  }
  await page.close()

  if (DO_MOBILE) {
    const cookies = await ctx.cookies()
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR' })
    await mctx.addCookies(cookies)
    const mp = await mctx.newPage()
    for (const [route, name] of DESKTOP_PAGES) {
      await mp.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' })
      await settle(mp)
      await mp.waitForTimeout(500)
      await mp.screenshot({ path: path.join(OUT, `${name}-mobile.png`), fullPage: true })
      console.log('mobile', route)
    }
    await mctx.close()
  }

  // Limpeza LGPD
  const del = await api.post(`${BASE}/api/lgpd/delete`, { data: { password, confirmText: 'EXCLUIR' }, headers: HEADERS })
  console.log('cleanup LGPD:', del.status())
  await ctx.close()
  await browser.close()
  console.log('capturas em', OUT)
}

main().catch((e) => {
  console.error('ui-audit falhou:', e)
  process.exit(1)
})
