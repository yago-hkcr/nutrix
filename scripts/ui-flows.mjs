/**
 * NUTRIX — Teste de fluxos reais na interface (regressão funcional no navegador).
 * Cobre: diário com seletor de alimento aninhado (camadas de modal), plano (gerar + receitas + compras),
 * evolução (peso + água + treino), alimentos (busca + detalhes) e perfil (salvar).
 * Uso: node scripts/ui-flows.mjs   (servidor local em http://localhost:3000)
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const OUT = path.join(process.cwd(), '.tmp-work', 'ui-audit')
const RUN_IP = `10.${(Date.now() % 180) + 30}.${Math.floor(Date.now() / 180) % 180}.15`
const HEADERS = { Origin: BASE, 'X-Forwarded-For': RUN_IP }
// Fator de tolerancia para bancos remotos (ex.: Turso): UI_SLOW_FACTOR=4 multiplica esperas/timeouts
const SLOW = Math.max(1, Number(process.env.UI_SLOW_FACTOR || 1))

let ok = 0, fail = 0
const fails = []
function pass(label) { ok++; console.log(`  PASS  ${label}`) }
function failed(label, detail = '') { fail++; fails.push(label); console.log(`  FAIL  ${label}${detail ? ' — ' + detail : ''}`) }

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try { return await chromium.launch({ channel, headless: true }) } catch {}
  }
  throw new Error('Sem Edge/Chrome')
}

async function settle(page, extra = 700) {
  extra = Math.round(extra * SLOW)
  await page.waitForLoadState('domcontentloaded').catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 8000 * SLOW }).catch(() => {})
  await page.waitForTimeout(extra)
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await launch()
  const ts = Date.now()
  const email = `ui.flows.${ts}@nutrix.test`
  const password = 'SenhaFlows123'
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' })
  const api = ctx.request

  const reg = await api.post(`${BASE}/api/auth/register`, { data: { name: 'Fluxos QA', email, password, lgpdConsent: true }, headers: HEADERS })
  if (reg.status() !== 200) throw new Error(`register ${reg.status()}`)
  const onb = await api.post(`${BASE}/api/profile/onboarding`, {
    data: {
      fullName: 'Fluxos QA', age: 29, sex: 'male', heightCm: 177, weightKg: 79,
      sport: 'Musculação', weeklyWorkouts: 4, avgWorkoutDurationMin: 60, intensity: 'moderate',
      objective: 'hypertrophy', allergies: [], mealsPerDay: 4, nonExerciseActivity: 'light', lgpdConsent: true,
    },
    headers: HEADERS,
  })
  if (onb.status() !== 200) throw new Error(`onboarding ${onb.status()}`)

  const page = await ctx.newPage()
  page.setDefaultTimeout(30000 * SLOW)
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 160)))
  const shot = async (name) => page.screenshot({ path: path.join(OUT, `flow-${name}.png`) })

  // ============ A) DIÁRIO — modal "Registrar refeição" + seletor de alimento aninhado ============
  console.log('\n--- Diário: registrar refeição com seletor de alimento ---')
  try {
    await page.goto(`${BASE}/diario`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1200)
    await page.getByRole('button', { name: /Registrar refeição/i }).first().click()
    const mealDialog = page.locator('[role="dialog"][aria-label="Registrar refeição"]')
    await mealDialog.waitFor({ state: 'visible', timeout: 5000 * SLOW })
    pass('Modal "Registrar refeição" abre')

    await mealDialog.getByRole('button', { name: /Buscar e adicionar alimento/i }).click()
    const picker = page.locator('[role="dialog"][aria-label="Escolher alimento para a refeição"]')
    await picker.waitFor({ state: 'visible', timeout: 5000 * SLOW })
    await page.waitForTimeout(Math.round(500 * SLOW))

    // Camadas: o seletor precisa estar ACIMA do modal de refeição
    const layers = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="dialog"]')).map((d) => ({
        label: d.getAttribute('aria-label'),
        z: Number(getComputedStyle(d.parentElement).zIndex || 0),
      })),
    )
    const mealZ = layers.find((l) => l.label === 'Registrar refeição')?.z ?? 0
    const pickerZ = layers.find((l) => l.label === 'Escolher alimento para a refeição')?.z ?? 0
    if (pickerZ > mealZ) pass(`Seletor de alimento aparece na frente (z=${pickerZ} > refeição z=${mealZ})`)
    else failed('Seletor de alimento aparece na frente', JSON.stringify(layers))

    // O elemento no centro do seletor é realmente o seletor (não o modal de trás)
    const topAtPicker = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-label="Escolher alimento para a refeição"]')
      if (!d) return null
      const r = d.getBoundingClientRect()
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + 30)
      return el ? Boolean(el.closest('[role="dialog"][aria-label="Escolher alimento para a refeição"]')) : false
    })
    if (topAtPicker) pass('Clique/toque no seletor atinge o seletor (não fica encoberto)')
    else failed('Clique/toque no seletor atinge o seletor')

    await picker.locator('input').first().fill('arroz')
    await page.waitForTimeout(Math.round(900 * SLOW))
    const firstResult = picker.locator('button[aria-busy]').first()
    await firstResult.waitFor({ state: 'visible', timeout: 5000 * SLOW })
    const firstName = (await firstResult.innerText()).split('\n')[0].trim()
    await firstResult.click()
    await picker.getByText(/Quantidade \(por gramas/i).waitFor({ state: 'visible', timeout: 5000 * SLOW })
    const gramsInput = picker.locator('input[inputmode="decimal"]').first()
    await gramsInput.fill('')
    await page.waitForTimeout(Math.round(250 * SLOW))
    const clearedVal = await gramsInput.inputValue()
    if (clearedVal === '') pass('Campo de gramas aceita apagar tudo (sem "0" preso)')
    else failed('Campo de gramas aceita apagar tudo', `valor="${clearedVal}"`)
    await gramsInput.fill('150')
    await page.waitForTimeout(Math.round(300 * SLOW))
    const scaleText = await picker.innerText()
    if (/Calorias/i.test(scaleText) && /Proteína/i.test(scaleText) && /Gordura/i.test(scaleText) && /kcal/i.test(scaleText)) pass('Balança nutricional recalculada em tempo real ao digitar as gramas')
    else failed('Balança nutricional recalculada em tempo real', scaleText.slice(0, 160))

    // Porções caseiras: adicionar por colher/fatia/unidade além de gramas (chips, sem menu suspenso nativo)
    const unitGroup = picker.locator('[role="radiogroup"][aria-label="Unidade de medida (gramas ou porção)"]')
    await unitGroup.waitFor({ state: 'visible', timeout: 8000 * SLOW })
    const portionChips = unitGroup.getByRole('radio').filter({ hasNotText: /^Gramas/ })
    await portionChips.first().waitFor({ state: 'visible', timeout: 15000 * SLOW }).catch(() => {})
    const chipCount = await portionChips.count()
    if (chipCount > 0) {
      const chip = portionChips.first()
      const chipText = (await chip.innerText()).replace(/\s+/g, ' ').trim()
      const gpuMatch = chipText.match(/\(([\d.,]+) g\)/)
      const gpu = gpuMatch ? Number(gpuMatch[1].replace(/\./g, '').replace(',', '.')) : 0
      await chip.click()
      await page.waitForTimeout(Math.round(450 * SLOW))
      const portionText = await picker.innerText()
      const qtyVal = await picker.locator('input[inputmode="decimal"]').first().inputValue()
      if (qtyVal === '1' && gpu > 0 && /Total:/i.test(portionText)) pass(`Porção caseira selecionada (${chipText}) → quantidade em unidades e total em gramas`)
      else failed('Porção caseira no seletor', `qty=${qtyVal} gpu=${gpu} texto=${portionText.slice(0, 140)}`)
      await picker.locator('input[inputmode="decimal"]').first().fill('2')
      await page.waitForTimeout(Math.round(450 * SLOW))
      const after2 = await picker.innerText()
      const expected2 = String(Math.round(gpu * 2 * 10) / 10).replace('.', ',')
      const expectedRe = expected2.replace(',', '[.,]')
      if (new RegExp('Total:\\s*' + expectedRe + '\\s*g').test(after2)) pass(`2 porções = ${expected2} g recalculados ao vivo (balança acompanha a porção)`)
      else failed('2 porções recalculam o total em gramas', `esperado ${expected2} g — ${after2.slice(0, 200)}`)
      // volta para gramas pelos chips e mantém o fluxo em 150 g
      await unitGroup.getByRole('radio', { name: /^Gramas/ }).click()
      await page.waitForTimeout(Math.round(300 * SLOW))
      await picker.locator('input[inputmode="decimal"]').first().fill('150')
      await page.waitForTimeout(Math.round(300 * SLOW))
    } else {
      failed('Chips de porções caseiras disponíveis', 'sem opções de porção para o alimento testado')
    }
    await picker.getByRole('button', { name: /Adicionar à refeição/i }).click()
    await picker.waitFor({ state: 'detached', timeout: 5000 * SLOW })
    await page.waitForTimeout(Math.round(400 * SLOW))

    const mealText = await mealDialog.innerText()
    if (mealText.includes(firstName.split(' ')[0]) && /Total desta refeição/i.test(mealText)) pass(`Alimento "${firstName}" (150 g) adicionado à refeição em rascunho`)
    else failed('Alimento adicionado à refeição em rascunho', mealText.slice(0, 160))
    await shot('diario-meal-modal')

    await mealDialog.getByRole('button', { name: /Salvar no diário/i }).click()
    await mealDialog.waitFor({ state: 'detached', timeout: 8000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(1500 * SLOW))
    const pageText = await page.locator('main').innerText()
    if (new RegExp(firstName.split(' ')[0], 'i').test(pageText) && /kcal/i.test(pageText)) pass('Refeição salva aparece no diário')
    else failed('Refeição salva aparece no diário')
    await shot('diario-salvo')

    // Recentes: abre o seletor direto de uma refeição e confere o alimento recém-adicionado em "Recentes"
    await page.getByRole('button', { name: /^Item$/ }).first().click()
    const recentPicker = page.locator('[role="dialog"][aria-label^="Adicionar a:"]')
    await recentPicker.waitFor({ state: 'visible', timeout: 5000 * SLOW })
    await page.waitForTimeout(Math.round(1300 * SLOW))
    const recentText = await recentPicker.innerText()
    if (/Recentes/i.test(recentText) && recentText.includes(firstName.split(' ')[0])) pass('Alimento recente aparece em "Recentes" sem precisar pesquisar')
    else failed('Alimento recente em "Recentes"', recentText.slice(0, 160))
    await shot('diario-recentes')
    await page.keyboard.press('Escape')
    await recentPicker.waitFor({ state: 'detached', timeout: 3000 * SLOW }).catch(() => {})
  } catch (e) {
    failed('Fluxo do diário concluído sem exceção', String(e.message || e).split('\n')[0])
    await shot('diario-erro').catch(() => {})
  }

  // ============ B) PLANO — gerar plano semanal, receitas com seletor aninhado, lista de compras ============
  console.log('\n--- Plano alimentar: gerar, receitas e compras ---')
  try {
    await page.goto(`${BASE}/plano`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1200)
    await page.getByRole('button', { name: /Gerar nova dieta/i }).click()
    await page.getByRole('button', { name: /Gerar plano semanal/i }).click()
    await page.waitForFunction(() => {
      const main = document.querySelector('main')
      return !!main && /Segunda-feira/.test(main.innerText) && /kcal/i.test(main.innerText)
    }, null, { timeout: 90000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(800 * SLOW))
    const planText = await page.locator('main').innerText()
    if (/Segunda|Semana|plano semanal/i.test(planText) && /kcal/i.test(planText)) pass('Plano semanal gerado e exibido na interface')
    else failed('Plano semanal gerado e exibido na interface')
    await shot('plano-gerado')

    // Receitas: abre modal de nova receita e usa o seletor de ingredientes (aninhado)
    await page.getByRole('tab', { name: /Receitas/ }).click()
    await page.waitForTimeout(Math.round(800 * SLOW))
    await page.getByRole('button', { name: /Nova receita|Criar primeira receita/i }).first().click()
    const recipeDialog = page.locator('[role="dialog"][aria-label="Criar nova receita"]')
    await recipeDialog.waitFor({ state: 'visible', timeout: 5000 * SLOW })
    await recipeDialog.locator('input').first().fill('Bowl proteico QA')
    await recipeDialog.getByRole('button', { name: /Adicionar ingrediente/i }).click()
    const ingPicker = page.locator('[role="dialog"][aria-label="Escolher ingrediente da base"]')
    await ingPicker.waitFor({ state: 'visible', timeout: 5000 * SLOW })
    await page.waitForTimeout(Math.round(400 * SLOW))
    const layers2 = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="dialog"]')).map((d) => ({ label: d.getAttribute('aria-label'), z: Number(getComputedStyle(d.parentElement).zIndex || 0) })),
    )
    const rz = layers2.find((l) => l.label === 'Criar nova receita')?.z ?? 0
    const pz = layers2.find((l) => l.label === 'Escolher ingrediente da base')?.z ?? 0
    if (pz > rz) pass(`Seletor de ingrediente fica acima do modal de receita (z=${pz} > ${rz})`)
    else failed('Seletor de ingrediente fica acima do modal de receita', JSON.stringify(layers2))
    await ingPicker.locator('input').first().fill('frango')
    await page.waitForTimeout(Math.round(900 * SLOW))
    await ingPicker.locator('button[aria-busy]').first().click()
    await ingPicker.getByText(/Quantidade \(por gramas/i).waitFor({ state: 'visible', timeout: 5000 * SLOW })
    await ingPicker.getByRole('button', { name: /Adicionar ingrediente|Adicionar à receita|Confirmar/i }).last().click()
    await ingPicker.waitFor({ state: 'detached', timeout: 5000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(400 * SLOW))
    const recipeText = await recipeDialog.innerText()
    if (/frango/i.test(recipeText)) pass('Ingrediente adicionado à receita')
    else failed('Ingrediente adicionado à receita', recipeText.slice(0, 160))
    if (/Total da receita/i.test(recipeText) && /Por porção/i.test(recipeText)) pass('Receita mostra total e porção recalculados em tempo real')
    else failed('Receita mostra total e porção em tempo real', recipeText.slice(0, 160))
    await recipeDialog.getByRole('button', { name: /Salvar receita/i }).click()
    await recipeDialog.waitFor({ state: 'detached', timeout: 8000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(1200 * SLOW))
    if ((await page.locator('main').innerText()).includes('Bowl proteico QA')) pass('Receita salva aparece na lista')
    else failed('Receita salva aparece na lista')
    await shot('plano-receitas')

    await page.getByRole('tab', { name: /Lista de compras/i }).click()
    await page.waitForTimeout(Math.round(1200 * SLOW))
    const shopText = await page.locator('main').innerText()
    if (/compras/i.test(shopText) && shopText.length > 200) pass('Lista de compras renderiza com o plano ativo')
    else failed('Lista de compras renderiza com o plano ativo')
  } catch (e) {
    failed('Fluxo do plano concluído sem exceção', String(e.message || e).split('\n')[0])
    await shot('plano-erro').catch(() => {})
  }

  // ============ C) EVOLUÇÃO — peso, água e treino ============
  console.log('\n--- Evolução: peso, hidratação e treino ---')
  try {
    await page.goto(`${BASE}/evolucao`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1200)
    await page.getByPlaceholder('Ex: 78.4').fill('79.5')
    await page.getByRole('button', { name: /Salvar avaliação/i }).click()
    await page.waitForFunction(() => {
      const main = document.querySelector('main')
      return !!main && /79[.,]5/.test(main.innerText)
    }, null, { timeout: 30000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(600 * SLOW))
    const evoText = await page.locator('main').innerText()
    if (/79[.,]5/.test(evoText)) pass('Avaliação de peso (79,5 kg) salva e exibida')
    else failed('Avaliação de peso salva e exibida')
    await shot('evolucao-corpo')

    await page.goto(`${BASE}/evolucao?tab=hidratacao`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1200)
    await page.getByRole('button', { name: '+250 ml' }).click()
    await page.waitForTimeout(Math.round(1200 * SLOW))
    const waterText = await page.locator('main').innerText()
    if (/250\s*ml|0[.,]25\s*L|250ml/i.test(waterText)) pass('Registro rápido de água (+250 ml) refletiu na tela')
    else failed('Registro rápido de água refletiu na tela', waterText.slice(0, 120))

    await page.goto(`${BASE}/evolucao?tab=treinos`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1200)
    const modality = page.getByPlaceholder('Ex: Musculação, Corrida...')
    await modality.fill('Corrida QA')
    await page.getByRole('button', { name: /Salvar treino/i }).click()
    await page.waitForTimeout(Math.round(1500 * SLOW))
    if ((await page.locator('main').innerText()).includes('Corrida QA')) pass('Treino registrado aparece na lista')
    else failed('Treino registrado aparece na lista')
    await shot('evolucao-treinos')
  } catch (e) {
    failed('Fluxo de evolução concluído sem exceção', String(e.message || e).split('\n')[0])
    await shot('evolucao-erro').catch(() => {})
  }

  // ============ D) ALIMENTOS — busca e modal de detalhes ============
  console.log('\n--- Alimentos: busca e detalhes ---')
  try {
    await page.goto(`${BASE}/alimentos`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1500)
    await page.getByPlaceholder(/Pesquise nome, marca/i).fill('banana')
    await page.waitForTimeout(Math.round(1200 * SLOW))
    const cards = page.locator('main h3.cursor-pointer')
    const count = await cards.count()
    if (count > 0) pass(`Busca "banana" retorna ${count} cartões`)
    else failed('Busca "banana" retorna cartões')
    await cards.first().click()
    const detail = page.locator('[role="dialog"]').first()
    await detail.waitFor({ state: 'visible', timeout: 5000 * SLOW })
    pass('Modal de detalhes do alimento abre')
    await shot('alimentos-detalhe')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(Math.round(400 * SLOW))
    if ((await page.locator('[role="dialog"]').count()) === 0) pass('Esc fecha o modal de detalhes')
    else failed('Esc fecha o modal de detalhes')
  } catch (e) {
    failed('Fluxo de alimentos concluído sem exceção', String(e.message || e).split('\n')[0])
    await shot('alimentos-erro').catch(() => {})
  }

  // ============ E) PERFIL — salvar configurações ============
  console.log('\n--- Perfil: salvar configurações ---')
  try {
    await page.goto(`${BASE}/perfil`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1200)
    await page.getByRole('button', { name: /Salvar configurações/i }).click()
    await page.waitForTimeout(Math.round(1200 * SLOW))
    const body = await page.locator('body').innerText()
    if (/salv|atualizad/i.test(body)) pass('Salvar configurações exibe confirmação')
    else failed('Salvar configurações exibe confirmação')
  } catch (e) {
    failed('Fluxo de perfil concluído sem exceção', String(e.message || e).split('\n')[0])
  }

  // ============ F) CALCULADORA NUTRICIONAL — cadastrar produto (rótulo) e receita ============
  console.log('\n--- Calculadora nutricional: produto e receita ---')
  try {
    await page.goto(`${BASE}/cadastrar`, { waitUntil: 'domcontentloaded' })
    await settle(page, 1200)

    // Produto: por porção de 30 g → 90 kcal, P6, C9, G3 → 300 kcal/100 g
    const prodName = `Barra QA ${Date.now() % 100000}`
    await page.getByPlaceholder(/Barra de proteína sabor chocolate/i).fill(prodName)
    await page.getByRole('radio', { name: /Por porção/i }).click()
    await page.waitForTimeout(Math.round(250 * SLOW))
    await page.getByLabel('Tamanho da porção em gramas').fill('30')
    await page.getByLabel('Valor energético em kcal').fill('90')
    await page.getByLabel('Proteínas em gramas').fill('6')
    await page.getByLabel('Carboidratos em gramas').fill('9')
    await page.getByLabel('Gorduras totais em gramas').fill('3')
    await page.waitForTimeout(Math.round(400 * SLOW))
    const calcText = await page.locator('main').innerText()
    if (/300\s*kcal/.test(calcText) && /Confere/i.test(calcText)) pass('Calculadora converte rótulo por porção (30 g) para 100 g (300 kcal) e confere com os macros')
    else failed('Calculadora converte rótulo por porção para 100 g', calcText.slice(0, 200))
    await shot('calculadora-produto')
    await page.getByRole('button', { name: /Salvar produto/i }).click()
    await page.waitForFunction(() => /Produto cadastrado/i.test(document.body.innerText), null, { timeout: 20000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(500 * SLOW))
    const savedText = await page.locator('main').innerText()
    if (savedText.includes('Produto cadastrado') && savedText.includes(prodName)) pass('Produto salvo pela calculadora aparece com a tabela nutricional')
    else failed('Produto salvo pela calculadora', savedText.slice(0, 200))

    // Receita: adiciona ingrediente (arroz) e confere tabela por porção
    await page.getByRole('tab', { name: /Receita/i }).click()
    await page.waitForTimeout(Math.round(500 * SLOW))
    const recName = `Marmita QA ${Date.now() % 100000}`
    await page.getByPlaceholder(/Bolo de aveia proteico/i).fill(recName)
    await page.getByRole('button', { name: /Adicionar ingrediente/i }).click()
    const ingPicker = page.locator('[role="dialog"][aria-label="Escolher ingrediente da receita"]')
    await ingPicker.waitFor({ state: 'visible', timeout: 6000 * SLOW })
    await ingPicker.locator('input').first().fill('arroz branco cozido')
    await page.waitForTimeout(Math.round(1200 * SLOW))
    await ingPicker.locator('button[aria-busy]').first().click()
    await ingPicker.getByText(/Quantidade \(por gramas/i).waitFor({ state: 'visible', timeout: 8000 * SLOW })
    await page.waitForTimeout(Math.round(600 * SLOW))
    await ingPicker.getByRole('button', { name: /Adicionar ingrediente/i }).click()
    await ingPicker.waitFor({ state: 'detached', timeout: 5000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(700 * SLOW))
    const recipeCalc = await page.locator('main').innerText()
    if (/Tabela calculadora da receita/i.test(recipeCalc) && /Por porção/i.test(recipeCalc) && /Total da receita/i.test(recipeCalc)) pass('Receita mostra total, por 100 g e por porção ao vivo')
    else failed('Receita mostra tabela ao vivo', recipeCalc.slice(0, 200))
    await shot('calculadora-receita')
    await page.getByRole('button', { name: /Salvar receita/i }).click()
    await page.waitForFunction(() => /Receita cadastrada/i.test(document.body.innerText), null, { timeout: 20000 * SLOW }).catch(() => {})
    await page.waitForTimeout(Math.round(500 * SLOW))
    if ((await page.locator('main').innerText()).includes('Receita cadastrada')) pass('Receita salva pela calculadora aparece com sucesso')
    else failed('Receita salva pela calculadora')
  } catch (e) {
    failed('Fluxo da calculadora concluído sem exceção', String(e.message || e).split('\n')[0])
    await shot('calculadora-erro').catch(() => {})
  }

  if (pageErrors.length === 0) pass('Nenhum erro JavaScript durante os fluxos')
  else failed('Nenhum erro JavaScript durante os fluxos', pageErrors.slice(0, 3).join(' ; '))

  // Limpeza LGPD
  const del = await api.post(`${BASE}/api/lgpd/delete`, { data: { password, confirmText: 'EXCLUIR' }, headers: HEADERS })
  console.log(`\nLimpeza LGPD: HTTP ${del.status()}`)
  console.log(`\n=== FLUXOS UI: ${ok} passaram, ${fail} falharam ===`)
  if (fails.length) console.log('Falhas: ' + fails.join(' | '))
  await ctx.close()
  await browser.close()
  process.exit(fail > 0 ? 1 : 0)
}

main().catch((e) => { console.error('ui-flows falhou:', e); process.exit(1) })
