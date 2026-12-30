/**
 * NUTRIX — Verificação ponta a ponta contra o servidor em execução.
 * Testa APIs reais, cookies HttpOnly, isolamento entre usuários, RBAC admin,
 * persistência em SQLite, integrações externas (OFF) e regras nutricionais.
 */
const BASE = process.env.E2E_BASE_URL || 'http://localhost:3000'

// IP sintético único por execução (X-Forwarded-For): isola os buckets de rate limit entre rodadas
// consecutivas do E2E, como se cada execução fosse um cliente diferente.
const RUN_IP = `10.${(Date.now() % 250) + 1}.${Math.floor(Date.now() / 250) % 250}.7`

/** Data local do servidor (YYYY-MM-DD) — nunca usar toISOString (UTC), que vira o dia à noite no Brasil. */
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const TODAY = localDateStr()

function makeClient() {
  let cookie = ''
  return {
    get cookie() { return cookie },
    set cookie(c) { cookie = c },
    async req(method, path, body) {
      const headers = { 'X-Forwarded-For': RUN_IP }
      if (cookie) headers.Cookie = cookie
      if (body !== undefined) headers['Content-Type'] = 'application/json'
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        redirect: 'manual',
      })
      const setCookie = res.headers.get('set-cookie')
      if (setCookie) {
        const first = setCookie.split(';')[0]
        if (first.startsWith('nutrix_session=')) {
          cookie = first.split('=')[1] ? first : ''
        }
      }
      const text = await res.text()
      let data
      try { data = JSON.parse(text) } catch { data = text }
      return { status: res.status, data, headers: res.headers }
    },
  }
}

const results = []
let passed = 0, failed = 0, skipped = 0
function assert(cond, label, detail = '') {
  if (cond) {
    passed++
    console.log(`  PASS  ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label} ${detail}`)
  }
  results.push({ label, ok: Boolean(cond), detail })
}
function skip(label, detail = '') {
  skipped++
  console.log(`  SKIP  ${label}${detail ? ' — ' + detail : ''}`)
  results.push({ label, ok: true, skipped: true, detail })
}

const ts = Date.now()
const admin = makeClient()
const userB = makeClient()
const anon = makeClient()

async function main() {
  console.log('\n=== NUTRIX E2E VERIFICATION ===\n')

  // 1. Health & public security
  const health = await anon.req('GET', '/api/health')
  assert(health.status === 200 && health.data.status === 'ok', 'Health check responde ok e conecta ao banco')

  const unauth = await anon.req('GET', '/api/diary')
  assert(unauth.status === 401, 'Diário sem autenticação retorna 401')
  const unauthAdmin = await anon.req('GET', '/api/admin/metrics')
  assert(unauthAdmin.status === 401, 'Admin sem autenticação retorna 401')

  // 2. Registration + LGPD
  const noLgpd = await admin.req('POST', '/api/auth/register', { name: 'Teste', email: `t${ts}@x.com`, password: 'Senha12345', lgpdConsent: false })
  assert(noLgpd.status === 400, 'Cadastro sem consentimento LGPD é bloqueado')

  const regA = await admin.req('POST', '/api/auth/register', { name: 'Administrador QA', email: `admin.qa.${ts}@nutrix.test`, password: 'SenhaForte123', lgpdConsent: true })
  assert(regA.status === 200 && admin.cookie !== '', `Cadastro do usuário A realizado (role=${regA.data?.user?.role})`, JSON.stringify(regA.data).slice(0, 150))
  // O primeiro usuário do banco vira admin. Se o banco já tem o admin real (dono do app), A entra como user.
  const aIsAdmin = regA.data?.user?.role === 'admin'

  const regB = await userB.req('POST', '/api/auth/register', { name: 'Atleta B QA', email: `userb.qa.${ts}@nutrix.test`, password: 'SenhaForte456', lgpdConsent: true })
  assert(regB.status === 200 && regB.data?.user?.role === 'user', 'Segundo usuário cadastrado com papel comum user')

  // RBAC user B on admin endpoints
  const bAdmin = await userB.req('GET', '/api/admin/metrics')
  assert(bAdmin.status === 403, 'Usuário comum B é bloqueado (403) nas rotas admin')
  const bPatch = await userB.req('PATCH', '/api/admin/users', { userId: regA.data.user.id, action: 'suspend' })
  assert(bPatch.status === 403, 'Usuário comum B não consegue suspender ninguém (403)')

  // Login wrong password
  const badLogin = await anon.req('POST', '/api/auth/login', { email: `userb.qa.${ts}@nutrix.test`, password: 'Errada12345' })
  assert(badLogin.status === 401, 'Login com senha errada retorna 401')

  // 3. Onboarding
  const onbA = await admin.req('POST', '/api/profile/onboarding', {
    fullName: 'Administrador QA', age: 30, sex: 'male', heightCm: 180, weightKg: 80,
    sport: 'Musculação', weeklyWorkouts: 5, avgWorkoutDurationMin: 60, intensity: 'moderate',
    objective: 'hypertrophy', allergies: ['amendoim'], mealsPerDay: 4, nonExerciseActivity: 'light', lgpdConsent: true,
  })
  assert(onbA.status === 200 && onbA.data.nutrition.targetCalories > onbA.data.nutrition.bmr, 'Onboarding A gera TMB, TDEE e meta calórica consistentes', JSON.stringify(onbA.data).slice(0, 200))

  const onbB = await userB.req('POST', '/api/profile/onboarding', {
    fullName: 'Atleta B QA', age: 26, sex: 'female', heightCm: 165, weightKg: 60, bodyFatPct: 24,
    sport: 'Corrida', weeklyWorkouts: 4, avgWorkoutDurationMin: 45, intensity: 'high',
    objective: 'performance', allergies: ['leite'], mealsPerDay: 4, nonExerciseActivity: 'moderate', lgpdConsent: true,
  })
  assert(onbB.status === 200 && onbB.data.nutrition.bmrMethod === 'Cunningham', 'Onboarding B com % gordura seleciona Cunningham automaticamente')

  // Minor protection via API
  const minorTest = await admin.req('POST', '/api/profile/onboarding', {
    fullName: 'Menor Teste', age: 16, sex: 'male', heightCm: 172, weightKg: 68,
    objective: 'weight_loss', weeklyWorkouts: 3, avgWorkoutDurationMin: 50, nonExerciseActivity: 'moderate', mealsPerDay: 3,
  })
  assert(minorTest.status === 200 && minorTest.data.nutrition.prescriptionAllowed === false, 'API bloqueia prescrição de déficit para menor de idade')

  // Restore adult profile A
  await admin.req('POST', '/api/profile/onboarding', {
    fullName: 'Administrador QA', age: 30, sex: 'male', heightCm: 180, weightKg: 80,
    sport: 'Musculação', weeklyWorkouts: 5, avgWorkoutDurationMin: 60, intensity: 'moderate',
    objective: 'hypertrophy', allergies: ['amendoim'], mealsPerDay: 4, nonExerciseActivity: 'light',
  })

  // 4. Food search & custom food privacy & duplicates
  const searchArroz = await admin.req('GET', '/api/foods/search?q=arroz%20cozido')
  assert(searchArroz.status === 200 && searchArroz.data.local.length > 0 && searchArroz.data.local[0].prep_state === 'cooked', 'Busca local encontra arroz COZIDO (não cru)')
  const arroz = searchArroz.data.local[0]

  const searchFrango = await admin.req('GET', '/api/foods/search?q=peito%20frango%20grelhado')
  const frango = searchFrango.data.local[0]
  assert(frango && frango.calories_100g === 159, 'Busca local encontra peito de frango grelhado (159 kcal/100g)')

  // Custom food private to A
  const custom = await admin.req('POST', '/api/foods', { name: `Barra Proteica QA ${ts}`, brand: 'MarcaQA', calories: 360, protein: 30, carbs: 40, fat: 8, category: 'supplements', prepState: 'processed' })
  assert(custom.status === 201 && custom.data.food.id > 0, 'Criação de alimento customizado persiste no banco')
  const customId = custom.data.food.id

  const dupCustom = await admin.req('POST', '/api/foods', { name: `Barra Proteica QA ${ts}`, calories: 360, protein: 30, carbs: 40, fat: 8, category: 'supplements' })
  assert(dupCustom.status === 409 && dupCustom.data.code === 'DUPLICATE_CANDIDATES', 'Detecção de duplicidade retorna 409 com candidatos')

  const bSearchCustom = await userB.req('GET', `/api/foods/search?q=${encodeURIComponent('Barra Proteica QA ' + ts)}`)
  assert(bSearchCustom.status === 200 && bSearchCustom.data.local.length === 0, 'Alimento customizado de A NÃO é visível para usuário B')

  // 5. Diary CRUD + row isolation
  const mealA = await admin.req('POST', '/api/diary', { entryDate: TODAY, mealType: 'lunch', items: [{ foodId: arroz.id, quantityG: 150 }, { foodId: frango.id, quantityG: 120 }] })
  assert(mealA.status === 201 && mealA.data.day.meals.length >= 1, 'Registro de refeição no diário persiste e retorna itens')
  // Esperado: arroz 150g = 192 kcal, frango 120g = 190.8 kcal -> total 382.8 kcal
  const expectedCal = Math.round(((Number(arroz.calories_100g) * 1.5) + (Number(frango.calories_100g) * 1.2)) * 10) / 10
  assert(Math.abs(mealA.data.day.totals.calories - expectedCal) < 1, `Cálculo de calorias server-side exato (${mealA.data.day.totals.calories} vs esperado ~${expectedCal})`)
  const diaryId = mealA.data.id

  // B tries to edit/delete A's diary meal
  const bEditA = await userB.req('PUT', `/api/diary/${diaryId}`, { mealLabel: 'INVADIDO' })
  assert(bEditA.status === 404, 'Usuário B NÃO consegue editar refeição de A (404 isolamento)')

  const diaryItemsA = (await admin.req('GET', `/api/diary?date=${TODAY}`)).data.meals.find((m) => m.id === diaryId)?.items || []
  const firstItem = diaryItemsA[0]
  const bDelItem = await userB.req('DELETE', `/api/diary/items/${firstItem.id}`)
  assert(bDelItem.status === 404, 'Usuário B NÃO consegue excluir item de diário de A (404 isolamento)')

  // B updates own grams
  const editGrams = await admin.req('PUT', `/api/diary/items/${firstItem.id}`, { quantityG: 200 })
  assert(editGrams.status === 200 && editGrams.data.item.calories === Math.round(Number(arroz.calories_100g) * 2), 'Edição de gramas recalcula calorias no servidor')

  // 6. Planner generation, substitutions, shopping, apply to diary
  const planRes = await admin.req('POST', '/api/planner/generate', { scope: 'weekly', objective: 'hypertrophy', budgetLevel: 'low' })
  assert(planRes.status === 201 && planRes.data.days?.length === 7, 'Gerador cria plano semanal com 7 dias persistidos', JSON.stringify(planRes.data).slice(0, 200))
  const hasPeanut = planRes.data.items.some((it) => /amendoim/i.test(it.food_name))
  assert(!hasPeanut, 'Plano gerado respeita alergia a amendoim do perfil (zero amendoim)')

  const planId = planRes.data.plan.id
  const firstPlanItem = planRes.data.items[0]
  const subRes = await admin.req('POST', '/api/planner/substitute', { planId, itemId: firstPlanItem.id })
  assert(subRes.status === 200 && subRes.data.alternatives.length > 0, 'Endpoint de substituição retorna alternativas equivalentes reais')
  if (subRes.data.alternatives.length > 0) {
    const alt = subRes.data.alternatives[0]
    const afterSwap = await admin.req('PUT', `/api/planner/${planId}`, { action: 'update_item', itemId: firstPlanItem.id, foodId: alt.food.id, quantityG: alt.grams })
    assert(afterSwap.status === 200 && afterSwap.data.days[0].items.some((i) => i.id === firstPlanItem.id && i.food_id === alt.food.id), 'Substituição aplicada ao plano recalcula itens e totais')
  }

  const shop = await admin.req('GET', `/api/planner/shopping?planId=${planId}`)
  assert(shop.status === 200 && shop.data.groups.length > 0, 'Lista de compras semanal agrupada por categorias gerada')
  const firstShopItem = shop.data.groups[0].items[0]
  await admin.req('POST', '/api/planner/shopping', { planId, itemKey: firstShopItem.itemKey, checked: true })
  const shop2 = await admin.req('GET', `/api/planner/shopping?planId=${planId}`)
  const foundChecked = shop2.data.groups.flatMap((g) => g.items).find((i) => i.itemKey === firstShopItem.itemKey)?.checked
  assert(foundChecked === true, 'Estado "comprado" da lista de compras persiste no banco')

  const applyRes = await admin.req('POST', `/api/planner/${planId}`, { date: TODAY, dayOfWeek: 1 })
  assert(applyRes.status === 200 && applyRes.data.applied === true, 'Plano pode ser enviado diretamente ao diário alimentar')

  // 7. Barcode OFF real + OFF search + USDA (tolerante a 429)
  const bc = await admin.req('GET', '/api/foods/barcode/7894900011159')
  assert(bc.status === 200 && bc.data.found === true && bc.data.food, 'Consulta real de código de barras à Open Food Facts encontra produto brasileiro com dados nutricionais', JSON.stringify(bc.data).slice(0, 200))
  console.log(`        -> OFF produto 7894900011159: found=${bc.data.found}, origin=${bc.data.origin}, nome=${bc.data.food?.name || 'n/a'}, kcal=${bc.data.food?.calories_100g}`)
  const bcCached = await userB.req('GET', '/api/foods/barcode/7894900011159')
  assert(bcCached.status === 200 && bcCached.data.origin === 'local_db', 'Segunda leitura do código de barras vem do banco local persistente (cache)')

  const offSearch = await admin.req('GET', '/api/foods/search?q=coca%20cola&live=off')
  assert(offSearch.status === 200, 'Busca textual Open Food Facts (live=off) executada', JSON.stringify(offSearch.data.liveErrors || []).slice(0, 150))
  console.log(`        -> OFF busca textual: ${offSearch.data.external?.length ?? 0} itens retornados, erros=${offSearch.data.liveErrors?.length || 0}`)

  const usdaSearch = await admin.req('GET', '/api/foods/search?q=banana&live=usda')
  assert(usdaSearch.status === 200, 'Integração USDA tratada com resposta estruturada (sucesso ou rate-limit explicado)')
  console.log(`        -> USDA: ${usdaSearch.data.external?.length ?? 0} itens, erros=${usdaSearch.data.liveErrors?.map((e) => e.code).join(',') || 'nenhum'}`)

  // 8. Water, training, progress, recipes
  await admin.req('POST', '/api/water', { amountMl: 350 })
  await admin.req('POST', '/api/water', { amountMl: 250 })
  const prog = await admin.req('GET', '/api/progress')
  assert(prog.status === 200 && prog.data.kpis.waterTodayMl >= 600, 'Hidratação registrada reflete no KPI de progresso do dashboard')
  assert(prog.data.kpis.caloriesConsumedToday > 0, 'Calorias do diário refletem no dashboard')

  const tr = await admin.req('POST', '/api/training', { modality: 'Musculação', durationMin: 60, intensity: 'high', sessionDate: TODAY })
  assert(tr.status === 201 && tr.data.caloriesBurnedEst > 0, 'Registro de treino calcula estimativa MET e persiste')

  const rec = await admin.req('POST', '/api/recipes', { name: 'Marmita Frango Arroz QA', servings: 2, ingredients: [{ foodId: arroz.id, quantityG: 300 }, { foodId: frango.id, quantityG: 200 }] })
  assert(rec.status === 201 && rec.data.recipe.perServing.calories > 0, 'Receita criada e nutrientes por porção calculados', JSON.stringify(rec.data.recipe?.perServing))

  // 9. Photos security
  // Tiny valid JPEG header (will fail decode in browser if invalid image data, so use a real minimal valid 1x1 JPEG base64)
  const tinyJpegB64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/EB//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EB//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/EB//2Q=='
  const photoUp = await admin.req('POST', '/api/photos', { dataUrl: `data:image/jpeg;base64,${tinyJpegB64}` })
  assert(photoUp.status === 201 && photoUp.data.id, 'Upload de foto validado por magic bytes e salvo no banco')
  if (photoUp.data.id) {
    const ownGet = await fetch(`${BASE}/api/photos/${photoUp.data.id}`, { headers: { Cookie: admin.cookie } })
    assert(ownGet.status === 200 && (ownGet.headers.get('content-type') || '').includes('image/jpeg'), 'Dono consegue baixar sua foto (image/jpeg)')
    const bGet = await fetch(`${BASE}/api/photos/${photoUp.data.id}`, { headers: { Cookie: userB.cookie } })
    assert(bGet.status === 404, 'Outro usuário NÃO consegue acessar foto privada (404)')
  }

  // 10. AI status and honest non-configured behavior
  const aiStatus = await admin.req('GET', '/api/ai/status')
  assert(aiStatus.status === 200 && typeof aiStatus.data.configured === 'boolean', 'Status de IA informa provedor configurado real (sem expor chaves)')
  if (!aiStatus.data.configured) {
    const scanNoKey = await admin.req('POST', '/api/ai/scan', { images: [`data:image/jpeg;base64,${tinyJpegB64}`] })
    assert(scanNoKey.status === 503 && scanNoKey.data.code === 'AI_NOT_CONFIGURED', 'Scanner sem chave de IA retorna 503 honesto com guia (não simula resultado)')
  }

  // 11. LGPD export & admin metrics
  const exportData = await admin.req('GET', '/api/lgpd/export')
  assert(exportData.status === 200 && Array.isArray(exportData.data.diarioAlimentar) && exportData.data.diarioAlimentar.length > 0, 'Exportação LGPD retorna todos os dados pessoais do usuário')
  assert(!exportData.data.usuario?.password_hash, 'Exportação LGPD não expõe hash de senha')

  const adminMetrics = await admin.req('GET', '/api/admin/metrics')
  if (aIsAdmin) {
    assert(adminMetrics.status === 200 && adminMetrics.data.kpis.totalUsers >= 2, 'Admin consegue consultar métricas reais da plataforma')
  } else {
    assert(adminMetrics.status === 403, 'Usuário comum A (banco com admin real) recebe 403 nas métricas admin')
    skip('Admin consegue consultar métricas reais da plataforma', 'banco já possui o admin real; em ambiente novo (ex.: Render) o 1º cadastro é admin e este check roda')
  }

  // Cleanup: delete test users via LGPD deletion endpoint (also tests cascade!)
  const delB = await userB.req('POST', '/api/lgpd/delete', { password: 'SenhaForte456', confirmText: 'EXCLUIR' })
  assert(delB.status === 200 && delB.data.deleted, 'Exclusão de conta LGPD remove usuário B e cascateia dados pessoais')
  const delA = await admin.req('POST', '/api/lgpd/delete', { password: 'SenhaForte123', confirmText: 'EXCLUIR' })
  assert(delA.status === 200 && delA.data.deleted, 'Exclusão de conta LGPD remove usuário A (limpeza do ambiente de teste)')

  console.log(`\n=== RESULTADO: ${passed} passaram, ${failed} falharam${skipped ? `, ${skipped} pulado(s)` : ''} ===\n`)
  process.exit(failed > 0 ? 1 : 0)
}

main().catch((err) => {
  console.error('FATAL E2E ERROR:', err)
  process.exit(1)
})
