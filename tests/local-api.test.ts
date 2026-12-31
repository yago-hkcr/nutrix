import { describe, expect, it } from 'vitest'
import { LocalFirstDb } from '../src/lib/local-db/engine'
import { MemoryLocalAdapter } from '../src/lib/local-db/adapter-memory'
import { handleLocalFirstRequest, isLocalFirstUrl } from '../src/lib/local-db/local-api'

const rice = {
  id: 1,
  name: 'Arroz branco cozido',
  prep_state: 'cooked',
  category: 'grains',
  calories_100g: 128,
  protein_100g: 2.5,
  carbs_100g: 28.1,
  fat_100g: 0.2,
  fiber_100g: 1.6,
  saturated_fat_100g: 0.1,
  sodium_mg_100g: 1,
  source_code: 'TACO',
  source_name: 'TACO',
}
const chicken = {
  id: 2,
  name: 'Peito de frango grelhado',
  prep_state: 'cooked',
  category: 'poultry',
  calories_100g: 165,
  protein_100g: 31,
  carbs_100g: 0,
  fat_100g: 3.6,
  fiber_100g: 0,
  saturated_fat_100g: 1,
  sodium_mg_100g: 74,
  source_code: 'USDA',
  source_name: 'USDA FoodData Central',
}

async function makeDb() {
  const db = new LocalFirstDb({ adapter: new MemoryLocalAdapter(), deviceId: 'dev-local-api-test' })
  await db.init()
  await db.setMeta('activeUserId', 7)
  await db.put('u7_goal', 'current', { id: 1, calories_kcal: 2400, protein_g: 160, carbs_g: 280, fat_g: 70, fiber_g: 30, water_ml: 2500 }, { sync: false })
  return db
}

function req(method: string, body?: any): RequestInit {
  return { method, body: body !== undefined ? JSON.stringify(body) : undefined }
}

describe('roteador local-first — diário e hidratação', () => {
  it('identifica apenas rotas de diário e água', () => {
    expect(isLocalFirstUrl('/api/diary?date=2026-12-30')).toBe(true)
    expect(isLocalFirstUrl('/api/water')).toBe(true)
    expect(isLocalFirstUrl('/api/foods/search?q=arroz')).toBe(false)
  })

  it('cria refeição offline com snapshot real e calcula totais sem rede', async () => {
    const db = await makeDb()
    const res = await handleLocalFirstRequest(
      '/api/diary',
      req('POST', {
        entryDate: '2026-12-30',
        mealType: 'lunch',
        mealLabel: 'Almoço',
        items: [
          { foodId: 1, quantityG: 200, foodSnapshot: rice },
          { foodId: 2, quantityG: 100, foodSnapshot: chicken },
        ],
      }),
      db,
    )
    expect(res?.status).toBe(201)
    expect(res?.data.id).toBeLessThan(0)
    expect(res?.data.day.meals).toHaveLength(1)
    expect(res?.data.day.meals[0].totals.calories).toBe(421)
    // 200g arroz = 256 kcal / 100g frango = 165 kcal → 421 kcal
    expect(res?.data.day.totals.calories).toBe(421)
    expect(res?.data.day.goal.calories_kcal).toBe(2400)
    expect(await db.pending()).toHaveLength(1)
  })

  it('lê o dia, adiciona item, edita gramas e exclui item/refeição', async () => {
    const db = await makeDb()
    const created = await handleLocalFirstRequest(
      '/api/diary',
      req('POST', { entryDate: '2026-12-30', mealType: 'lunch', items: [{ foodId: 1, quantityG: 100, foodSnapshot: rice }] }),
      db,
    )
    const mealId = created!.data.id
    const day = await handleLocalFirstRequest('/api/diary?date=2026-12-30', req('GET'), db)
    expect(day?.data.totals.calories).toBe(128)
    const meal = day!.data.meals[0]

    const appended = await handleLocalFirstRequest(
      `/api/diary/${mealId}`,
      req('PUT', { items: [...meal.items.map((it: any) => ({ foodId: it.food_id, quantityG: it.quantity_g, foodSnapshot: it.food_snapshot })), { foodId: 2, quantityG: 100, foodSnapshot: chicken }] }),
      db,
    )
    expect(appended?.status).toBe(200)
    expect(appended?.data.day.totals.calories).toBe(293)
    const itemId = appended!.data.day.meals[0].items[0].id

    const edited = await handleLocalFirstRequest(`/api/diary/items/${itemId}`, req('PUT', { quantityG: 200 }), db)
    expect(edited?.status).toBe(200)
    expect(edited?.data.item.calories).toBe(256)
    expect(edited?.data.item.quantity_g).toBe(200)

    const removed = await handleLocalFirstRequest(`/api/diary/items/${itemId}`, req('DELETE'), db)
    expect(removed?.status).toBe(200)
    const afterRemove = await handleLocalFirstRequest('/api/diary?date=2026-12-30', req('GET'), db)
    expect(afterRemove?.data.totals.calories).toBe(165)

    const deleted = await handleLocalFirstRequest(`/api/diary/${mealId}`, req('DELETE'), db)
    expect(deleted?.status).toBe(200)
    const empty = await handleLocalFirstRequest('/api/diary?date=2026-12-30', req('GET'), db)
    expect(empty?.data.meals).toHaveLength(0)
  })

  it('registra, lista e exclui água localmente e calcula série semanal', async () => {
    const db = await makeDb()
    const w1 = await handleLocalFirstRequest('/api/water', req('POST', { amountMl: 500, logDate: '2026-12-30', loggedAt: '10:00' }), db)
    expect(w1?.status).toBe(201)
    await handleLocalFirstRequest('/api/water', req('POST', { amountMl: 300, logDate: '2026-12-30', loggedAt: '12:00' }), db)
    const list = await handleLocalFirstRequest('/api/water?date=2026-12-30', req('GET'), db)
    expect(list?.data.totalMl).toBe(800)
    expect(list?.data.targetMl).toBe(2500)
    expect(list?.data.logs).toHaveLength(2)

    const series = await handleLocalFirstRequest('/api/diary?start=2026-12-24&end=2026-12-30', req('GET'), db)
    expect(series?.data.days).toHaveLength(7)
    expect(series?.data.days[6].waterMl).toBe(800)

    const del = await handleLocalFirstRequest(`/api/water?id=${w1!.data.id}`, req('DELETE'), db)
    expect(del?.status).toBe(200)
    const after = await handleLocalFirstRequest('/api/water?date=2026-12-30', req('GET'), db)
    expect(after?.data.totalMl).toBe(300)
  })

  it('retorna null quando não há usuário ativo (fallback para rede)', async () => {
    const db = new LocalFirstDb({ adapter: new MemoryLocalAdapter(), deviceId: 'dev-local-api-test-2' })
    await db.init()
    expect(await handleLocalFirstRequest('/api/diary?date=2026-12-30', req('GET'), db)).toBeNull()
  })
})
