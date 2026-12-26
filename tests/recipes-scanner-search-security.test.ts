import { describe, it, expect } from 'vitest'
import { calculateRecipe } from '../src/lib/nutrition/recipes'
import { extractJsonObject, isStrongExternalMatch, matchComponentToFoods, sanitizeVisionResponse } from '../src/lib/nutrition/scanner-utils'
import { expandSynonyms, levenshtein, scoreFoodMatch, searchLocalFoods } from '../src/lib/nutrition/food-search'
import { TACO_SEED, USDA_SEED } from '../src/lib/db/seed-foods'
import type { FoodItem } from '../src/lib/nutrition/types'
import { validateImageBuffer } from '../src/lib/server/image-utils'
import { hashPassword, verifyPassword } from '../src/lib/auth/password'

describe('Cálculo de receitas', () => {
  it('Soma ingredientes reais e divide por número de porções', () => {
    const r = calculateRecipe(
      [
        { foodId: 1, foodName: 'Arroz', quantityG: 200, per100: { calories_100g: 128, protein_100g: 2.5, carbs_100g: 28.1, fat_100g: 0.2, fiber_100g: 1.6 } },
        { foodId: 2, foodName: 'Frango', quantityG: 200, per100: { calories_100g: 159, protein_100g: 32, carbs_100g: 0, fat_100g: 2.2 } },
      ],
      2,
    )
    // Total: 256 + 318 = 574 kcal -> por porção 287 kcal
    expect(r.total.calories).toBeCloseTo(574, 1)
    expect(r.perServing.calories).toBeCloseTo(287, 1)
    expect(r.perServing.protein).toBeCloseTo(((200 * 0.025) + (200 * 0.32)) / 2, 1)
  })
  it('Rejeita número de porções inválido', () => {
    expect(() => calculateRecipe([{ foodId: 1, foodName: 'X', quantityG: 100, per100: { calories_100g: 100, protein_100g: 10, carbs_100g: 10, fat_100g: 1 } }], 0)).toThrow()
  })
})

describe('Parser do Scanner de IA e reconciliação com banco real', () => {
  it('Extrai JSON dentro de blocos markdown ```json```', () => {
    const raw = 'Aqui está a análise:\n```json\n{"dish_summary":"Prato executivo","components":[{"name":"Arroz branco cozido","estimated_grams":150,"confidence":0.9,"prep_state":"cooked"}],"warnings":["óleo incerto"]}\n```\nFim.'
    const res = sanitizeVisionResponse(raw)
    expect(res.dishSummary).toBe('Prato executivo')
    expect(res.components).toHaveLength(1)
    expect(res.warnings[0]).toMatch(/estimadas visualmente/i)
  })

  it('Limita confiança 0..1 e gramas plausíveis e nunca usa calorias alucinadas pela IA', () => {
    const raw = JSON.stringify({
      components: [
        { name: 'Peito de frango grelhado', estimated_grams: 120, confidence: 95, prep_state: 'cooked' },
        { name: 'Alimento inexistente xyz987', estimated_grams: 999999, confidence: -5, prep_state: 'cooked' },
      ],
    })
    const res = sanitizeVisionResponse(raw)
    expect(res.components[0].confidence).toBe(0.95)
    expect(res.components[1].estimatedGrams).toBe(1500) // clamp superior
    expect(res.components[1].confidence).toBe(0)
  })

  it('Associa componentes a alimentos reais e calcula nutrientes via banco (não via IA)', () => {
    const catalog: FoodItem[] = TACO_SEED.map((s, i) => ({
      id: i + 1,
      owner_id: null,
      source_code: s.source,
      source_name: s.source,
      external_id: s.external_id,
      name: s.name,
      international_name: s.international_name ?? null,
      category: s.category,
      brand: null,
      barcode: null,
      calories_100g: s.calories_100g,
      protein_100g: s.protein_100g,
      carbs_100g: s.carbs_100g,
      fat_100g: s.fat_100g,
      saturated_fat_100g: null,
      fiber_100g: s.fiber_100g ?? null,
      sugars_100g: null,
      sodium_mg_100g: null,
      serving_size_g: 100,
      unit_weight_g: s.unit_weight_g ?? null,
      prep_state: s.prep_state,
      country: 'BR',
      budget_tier: 'low',
      image_url: null,
      verified: 1,
      updated_at: '',
      allergens: [],
      tags: [],
    }))
    const res = sanitizeVisionResponse(JSON.stringify({ components: [{ name: 'Peito de frango grelhado sem pele', estimated_grams: 200, confidence: 0.92, prep_state: 'cooked' }] }))
    const m = matchComponentToFoods(res.components[0], catalog)
    expect(m.matchedFood).not.toBeNull()
    expect(m.matchedFood!.calories_100g).toBe(159)
    // 200g de frango 159 kcal/100g = 318 kcal calculados pelo motor, não pela IA
    expect(m.nutrition!.calories).toBeCloseTo(318, 1)
  })

  it('Lança erro claro quando IA não encontra alimentos', () => {
    expect(() => sanitizeVisionResponse('{"components": []}')).toThrow(/Nenhum alimento/)
    expect(() => extractJsonObject('sem json nenhum')).toThrow()
  })
})

describe('Busca tolerante a erros, sinônimos e separação cru/cozido', () => {
  it('Remove acentos e mapeia sinônimos regionais (aipim/mandioca, pão de sal)', () => {
    expect(expandSynonyms('aipim')).toContain('mandioca')
    expect(expandSynonyms('pão de sal')).toContain('pao frances')
  })
  it('Levenshtein e busca toleram typo comum (frnago -> frango)', () => {
    expect(levenshtein('frnago', 'frango')).toBe(2)
    const items = TACO_SEED.map((s, i) => ({ ...s, id: i + 1, source_code: s.source })) as unknown as FoodItem[]
    const found = searchLocalFoods('peito frango grelhado', items)
    expect(found[0].name).toContain('Peito de frango grelhado')
    const scoreTypo = scoreFoodMatch('frngo', items.find((x) => x.name.includes('frango'))!)
    expect(scoreTypo).toBeGreaterThan(20)
  })
  it('Distingue arroz cru (USDA 365 kcal) de arroz cozido (TACO 128 kcal) na pesquisa com "cozido"', () => {
    const items = [...TACO_SEED, ...USDA_SEED].map((s, i) => ({ ...s, id: i + 1, source_code: s.source })) as unknown as FoodItem[]
    const cookedResults = searchLocalFoods('arroz cozido', items)
    expect(cookedResults[0].prep_state).toBe('cooked')
    expect(cookedResults[0].calories_100g).toBeLessThan(140)
  })
})

describe('Segurança de upload (magic bytes) e hash de senha', () => {
  it('Aceita JPEG real e rejeita script/executável disfarçado de imagem', () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)])
    expect(validateImageBuffer(jpeg, 'image/jpeg').ok).toBe(true)
    const fakeJpeg = Buffer.from('<?php system($_GET["cmd"]); ?>')
    const res = validateImageBuffer(fakeJpeg, 'image/jpeg')
    expect(res.ok).toBe(false)
    expect(validateImageBuffer(jpeg, 'image/svg+xml').ok).toBe(false)
  })
  it('PNG valida assinatura', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(20).fill(0)])
    expect(validateImageBuffer(png, 'image/png').ok).toBe(true)
  })
  it('scrypt hash + verificação funciona e senha errada falha', () => {
    const hash = hashPassword('SenhaForte123!')
    expect(hash.startsWith('scrypt$')).toBe(true)
    expect(verifyPassword('SenhaForte123!', hash)).toBe(true)
    expect(verifyPassword('senhaErrada!', hash)).toBe(false)
    expect(() => hashPassword('curta')).toThrow()
  })
})

describe('Enriquecimento externo (Open Food Facts) no Scanner — critério anti-falso-positivo', () => {
  const base = { prep_state: 'processed' }
  it('Rejeita "fried egg" associado a "Tilda Steamed Egg Fried Rice" (prato de arroz, não ovo frito)', () => {
    expect(isStrongExternalMatch('Fried egg', { ...base, name: 'Tilda Steamed Egg Fried Rice', brand: 'Tilda' })).toBe(false)
  })
  it('Rejeita "fried egg" associado a "Classic Egg Fried Rice" e "Egg Fried Rice"', () => {
    expect(isStrongExternalMatch('Fried egg', { ...base, name: 'Classic Egg Fried Rice', brand: 'Worldwide Foods' })).toBe(false)
    expect(isStrongExternalMatch('Fried egg', { ...base, name: 'EGG FRIED RICE', brand: "Ben's Original" })).toBe(false)
  })
  it('Aceita "fried egg" associado a "Egg fried" (produto é exatamente o alimento consultado)', () => {
    expect(isStrongExternalMatch('Fried egg', { ...base, name: 'Egg fried', brand: 'Morrisons' })).toBe(true)
  })
  it('Rejeita "beef steak" associado a hambúrguer cru francês "Steack Haché 15%"', () => {
    expect(isStrongExternalMatch('Beef steak', { ...base, name: 'Steack Haché 15%', brand: 'Charal' })).toBe(false)
  })
  it('Aceita quando a consulta menciona a marca e o nome do produto', () => {
    expect(isStrongExternalMatch('Coca cola', { ...base, name: 'Coca Cola', brand: 'Coca-Cola' })).toBe(true)
  })
})

describe('Catálogo ampliado (TACO 4ª ed.) — itens de pratos brasileiros comuns', () => {
  const catalog: FoodItem[] = [...TACO_SEED, ...USDA_SEED].map((s, i) => ({
    id: i + 1,
    owner_id: null,
    source_code: s.source,
    source_name: s.source,
    external_id: s.external_id,
    name: s.name,
    international_name: s.international_name ?? null,
    category: s.category,
    brand: null,
    barcode: null,
    calories_100g: s.calories_100g,
    protein_100g: s.protein_100g,
    carbs_100g: s.carbs_100g,
    fat_100g: s.fat_100g,
    saturated_fat_100g: null,
    fiber_100g: s.fiber_100g ?? null,
    sugars_100g: null,
    sodium_mg_100g: null,
    serving_size_g: 100,
    unit_weight_g: s.unit_weight_g ?? null,
    prep_state: s.prep_state,
    country: 'BR',
    budget_tier: 'low',
    image_url: null,
    verified: 1,
    updated_at: '',
    allergens: [],
    tags: [],
  }))

  const matchOne = (name: string, prepState = 'cooked', grams = 100) => {
    const parsed = sanitizeVisionResponse(JSON.stringify({ components: [{ name, estimated_grams: grams, confidence: 0.9, prep_state: prepState }] }))
    return matchComponentToFoods(parsed.components[0], catalog)
  }

  it('"Ovo frito" encontra o ovo frito TACO (240 kcal/100g) e não um produto industrializado', () => {
    const m = matchOne('Ovo frito', 'fried', 50)
    expect(m.matchedFood?.name).toBe('Ovo de galinha frito')
    expect(m.matchedFood?.calories_100g).toBeCloseTo(240.2, 1)
    expect(m.nutrition!.calories).toBeCloseTo(120.1, 0)
  })

  it('"Bife bovino" encontra o bife grelhado TACO (193,7 kcal/100g, 35,9 g proteína)', () => {
    const m = matchOne('Bife bovino', 'cooked', 150)
    expect(m.matchedFood?.name).toMatch(/Bife bovino grelhado/)
    expect(m.matchedFood?.protein_100g).toBeCloseTo(35.88, 2)
  })

  it('"Batata frita tipo chips" prioriza chips; "Batata frita" prioriza palito', () => {
    expect(matchOne('Batata frita tipo chips', 'fried', 90).matchedFood?.name).toMatch(/chips/)
    expect(matchOne('Batata frita', 'fried', 100).matchedFood?.name).toBe('Batata frita palito')
  })

  it('"Azeitona preta", "Rúcula" e "Queijo mozarela" encontram itens TACO reais', () => {
    expect(matchOne('Azeitona preta', 'processed', 10).matchedFood?.name).toMatch(/Azeitona preta/)
    expect(matchOne('Rúcula', 'raw', 25).matchedFood?.name).toMatch(/Rúcula crua/)
    expect(matchOne('Queijo mozarela', 'processed', 30).matchedFood?.name).toMatch(/Queijo mozarela/)
  })
})
