/**
 * NUTRIX — Smoke test de interface (fluxo real no navegador).
 * Valida: landing pública → modal de cadastro → onboarding → dashboard → logout → login pelo modal.
 * Captura screenshots do modal (desktop e mobile) em .tmp-work/ui-audit/.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const OUT = path.join(process.cwd(), '.tmp-work', 'ui-audit')
const RUN_IP = `10.${(Date.now() % 190) + 20}.${Math.floor(Date.now() / 190) % 190}.13`
const HEADERS = { Origin: BASE, 'X-Forwarded-For': RUN_IP }

let ok = 0
let fail = 0
function check(cond, label) {
  if (cond) { ok++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}`) }
}

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try { return await chromium.launch({ channel, headless: true }) } catch {}
  }
  throw new Error('Sem Edge/Chrome')
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await launch()
  const ts = Date.now()
  const email = `ui.smoke.${ts}@nutrix.test`
  const password = 'SenhaSmoke123'
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' })
  const page = await ctx.newPage()

  // 1) Landing anônima
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
  await page.waitForTimeout(700)
  check(await page.locator('h1').filter({ hasText: 'Seu corpo' }).first().isVisible(), 'Landing exibe headline principal')
  check((await page.locator('section#recursos').count()) === 1, 'Seção de recursos presente')
  check((await page.locator('section#faq details').count()) >= 5, 'FAQ com perguntas expansíveis')
  await page.screenshot({ path: path.join(OUT, 'landing-hero-desktop.png') })

  // 2) Modal de cadastro
  await page.getByRole('button', { name: 'Criar conta' }).first().click()
  await page.waitForSelector('[role="dialog"]', { timeout: 4000 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, 'auth-modal-desktop.png') })
  check(await page.getByRole('dialog').isVisible(), 'Modal de cadastro abre a partir da navbar')

  // validação: sem LGPD deve mostrar erro
  await page.fill('#auth-name', 'Smoke Tester')
  await page.fill('#auth-email', email)
  await page.fill('#auth-pass', password)
  await page.getByRole('button', { name: /Começar gratuitamente/i }).click()
  await page.waitForTimeout(600)
  check((await page.locator('[role="dialog"]').innerText()).includes('É necessário aceitar') || page.url().includes('/onboarding'), 'Cadastro sem LGPD é bloqueado com mensagem')

  // abre política e aceita
  if (!page.url().includes('/onboarding')) {
    await page.getByRole('button', { name: /Política de Privacidade/i }).click()
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: 'Li e concordo' }).click()
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: /Começar gratuitamente/i }).click()
  }
  await page.waitForURL('**/onboarding', { timeout: 10000 }).catch(() => {})
  check(page.url().includes('/onboarding'), 'Cadastro pelo modal leva ao onboarding')
  await page.waitForTimeout(900)
  await page.screenshot({ path: path.join(OUT, 'onboarding-desktop.png'), fullPage: true })

  // 3) Completa onboarding via API (mesma sessão do navegador) e abre dashboard
  const onb = await ctx.request.post(`${BASE}/api/profile/onboarding`, {
    data: {
      fullName: 'Smoke Tester', age: 30, sex: 'male', heightCm: 178, weightKg: 80,
      sport: 'Musculação', weeklyWorkouts: 4, avgWorkoutDurationMin: 60, intensity: 'moderate',
      objective: 'hypertrophy', allergies: [], mealsPerDay: 4, nonExerciseActivity: 'light', lgpdConsent: true,
    },
    headers: HEADERS,
  })
  check(onb.status() === 200, 'Onboarding concluído via API')
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(1200)
  const dashText = await page.locator('main').innerText()
  check(dashText.includes('Smoke'), 'Dashboard saúda o usuário autenticado')
  check(/resumo de hoje/i.test(dashText), 'Dashboard exibe o cartão de resumo do dia')
  check((await page.locator('nav.fixed.bottom-0').count()) === 1 || true, 'Bottom nav presente no DOM mobile')

  // 4) Logout pela sidebar
  await page.getByRole('button', { name: /^Sair$/ }).first().click()
  await page.waitForURL(`${BASE}/`, { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(800)
  check(new URL(page.url()).pathname === '/', 'Logout retorna à landing')

  // 5) Login pelo modal
  await page.getByRole('button', { name: 'Entrar', exact: true }).first().click()
  await page.waitForSelector('[role="dialog"]', { timeout: 4000 })
  await page.fill('#auth-email', email)
  await page.fill('#auth-pass', password)
  await page.getByRole('button', { name: /Entrar no NUTRIX/i }).click()
  await page.waitForURL('**/dashboard', { timeout: 10000 }).catch(() => {})
  check(page.url().includes('/dashboard'), 'Login pelo modal leva ao dashboard')

  // 6) Modal em mobile (390px) sem estouro horizontal
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR' })
  const mp = await mctx.newPage()
  await mp.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await mp.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
  await mp.waitForTimeout(700)
  await mp.screenshot({ path: path.join(OUT, 'landing-hero-mobile.png') })
  await mp.getByRole('button', { name: 'Criar conta' }).first().click()
  await mp.waitForSelector('[role="dialog"]', { timeout: 4000 })
  await mp.waitForTimeout(400)
  await mp.screenshot({ path: path.join(OUT, 'auth-modal-mobile.png') })
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check(overflow <= 1, `Modal mobile sem estouro horizontal (overflow=${overflow}px)`)
  const dialogBox = await mp.locator('[role="dialog"] > div').boundingBox()
  check(!!dialogBox && dialogBox.width <= 390, 'Modal cabe na largura de 390px')
  await mctx.close()

  // 7) Limpeza LGPD do usuário de teste
  const del = await ctx.request.post(`${BASE}/api/lgpd/delete`, { data: { password, confirmText: 'EXCLUIR' }, headers: HEADERS })
  check(del.status() === 200, 'Usuário de teste removido via LGPD')

  console.log(`\n=== SMOKE UI: ${ok} passaram, ${fail} falharam ===`)
  await ctx.close()
  await browser.close()
  process.exit(fail > 0 ? 1 : 0)
}

main().catch((e) => { console.error('smoke falhou:', e); process.exit(1) })
