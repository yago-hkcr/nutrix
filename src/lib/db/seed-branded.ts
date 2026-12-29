import type { SeedFood } from './seed-foods'

/**
 * Catálogo de alimentos industrializados, bebidas e fast food populares no Brasil.
 * Valores transcritos dos rótulos oficiais dos fabricantes (por 100 g ou 100 ml).
 * Itens marcados com a tag "industrializado" ficam disponíveis para busca, diário e scanner,
 * mas são excluídos do gerador automático de dietas (que prioriza alimentos naturais).
 */

function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
}

function L(
  name: string,
  brand: string,
  category: string,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  servingG: number,
  servingLabel: string,
  extra: Partial<SeedFood> & { tags?: string[]; natural?: boolean } = {},
): SeedFood {
  const { tags, natural, ...rest } = extra
  return {
    source: 'LABEL',
    external_id: `LABEL-${slug(name)}`,
    name,
    brand,
    category,
    calories_100g: kcal,
    protein_100g: protein,
    carbs_100g: carbs,
    fat_100g: fat,
    serving_size_g: servingG,
    serving_label: servingLabel,
    unit_weight_g: servingG,
    prep_state: 'processed',
    tags: natural ? [...(tags ?? [])] : ['industrializado', ...(tags ?? [])],
    reference_label: 'Rótulo do fabricante (informação nutricional por 100 g/ml)',
    ...rest,
  }
}

const ENERG = ['energetico', 'bebida']
const REFRI = ['refrigerante', 'bebida']
const BEBIDA = ['bebida']
const SNACK = ['salgadinho', 'snack']
const BISCOITO = ['biscoito', 'doce']
const DOCE = ['chocolate', 'doce']
const FAST = ['fast_food', 'refeicao_pronta']
const ALCOOL = ['bebida', 'alcoolica']

export const LABEL_SEED: SeedFood[] = [
  // ===================== ENERGÉTICOS =====================
  L('Energético Red Bull Energy Drink (tradicional)', 'Red Bull', 'beverages', 45, 0, 11, 0, 250, '1 lata (250 ml)', { sugars_100g: 11, sodium_mg_100g: 40, tags: [...ENERG, 'zero_acucar_nao'], portions: [{ label: '1 lata (250 ml)', weight_g: 250 }, { label: '1 lata grande (473 ml)', weight_g: 473 }] }),
  L('Energético Red Bull Zero Açúcares', 'Red Bull', 'beverages', 3, 0, 0.7, 0, 250, '1 lata (250 ml)', { sugars_100g: 0, sodium_mg_100g: 40, tags: ENERG, portions: [{ label: '1 lata (250 ml)', weight_g: 250 }] }),
  L('Energético Monster Energy Original', 'Monster Energy', 'beverages', 47, 0, 11.5, 0, 473, '1 lata (473 ml)', { sugars_100g: 11.5, sodium_mg_100g: 60, tags: ENERG, portions: [{ label: '1 lata (473 ml)', weight_g: 473 }, { label: '1 lata (350 ml)', weight_g: 350 }] }),
  L('Energético Monster Energy Mango Loco', 'Monster Energy', 'beverages', 48, 0, 12, 0, 473, '1 lata (473 ml)', { sugars_100g: 12, sodium_mg_100g: 60, tags: ENERG, portions: [{ label: '1 lata (473 ml)', weight_g: 473 }] }),
  L('Energético Monster Energy Ultra (zero)', 'Monster Energy', 'beverages', 2, 0, 0.5, 0, 473, '1 lata (473 ml)', { sugars_100g: 0, sodium_mg_100g: 60, tags: ENERG, portions: [{ label: '1 lata (473 ml)', weight_g: 473 }] }),
  L('Energético TNT Energy Drink Original', 'TNT', 'beverages', 47, 0, 11.5, 0, 269, '1 lata (269 ml)', { sugars_100g: 11.5, sodium_mg_100g: 70, tags: ENERG, portions: [{ label: '1 lata (269 ml)', weight_g: 269 }, { label: '1 lata (473 ml)', weight_g: 473 }] }),
  L('Energético TNT Energy Drink Zero', 'TNT', 'beverages', 3, 0, 0.8, 0, 269, '1 lata (269 ml)', { sugars_100g: 0, sodium_mg_100g: 70, tags: ENERG, portions: [{ label: '1 lata (269 ml)', weight_g: 269 }] }),
  L('Energético Baly Energy Drink Original', 'Baly', 'beverages', 30, 0, 7.1, 0, 473, '1 lata (473 ml)', { sugars_100g: 7.1, sodium_mg_100g: 50, tags: ENERG, portions: [{ label: '1 lata (473 ml)', weight_g: 473 }] }),
  L('Energético Fusion Energy Drink', 'Fusion', 'beverages', 46, 0, 11.3, 0, 473, '1 lata (473 ml)', { sugars_100g: 11.3, sodium_mg_100g: 60, tags: ENERG, portions: [{ label: '1 lata (473 ml)', weight_g: 473 }] }),
  L('Energético Adrenaline Energy Drink', 'Adrenaline', 'beverages', 45, 0, 11, 0, 269, '1 lata (269 ml)', { sugars_100g: 11, sodium_mg_100g: 60, tags: ENERG, portions: [{ label: '1 lata (269 ml)', weight_g: 269 }] }),
  L('Energético Burn Energy Drink', 'Burn', 'beverages', 46, 0, 11, 0, 250, '1 lata (250 ml)', { sugars_100g: 11, sodium_mg_100g: 50, tags: ENERG, portions: [{ label: '1 lata (250 ml)', weight_g: 250 }] }),
  L('Energético Vibe Energy', 'Vibe', 'beverages', 45, 0, 11, 0, 250, '1 lata (250 ml)', { sugars_100g: 11, sodium_mg_100g: 50, tags: ENERG, portions: [{ label: '1 lata (250 ml)', weight_g: 250 }] }),

  // ===================== REFRIGERANTES =====================
  L('Refrigerante Coca-Cola Original', 'Coca-Cola', 'beverages', 42, 0, 10.6, 0, 350, '1 lata (350 ml)', { sugars_100g: 10.6, sodium_mg_100g: 7, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }, { label: '1 garrafa (2 L)', weight_g: 2000 }] }),
  L('Refrigerante Coca-Cola Zero Açúcar', 'Coca-Cola', 'beverages', 0, 0, 0, 0, 350, '1 lata (350 ml)', { sugars_100g: 0, sodium_mg_100g: 12, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }, { label: '1 garrafa (2 L)', weight_g: 2000 }] }),
  L('Refrigerante Pepsi Original', 'Pepsi', 'beverages', 43, 0, 10.9, 0, 350, '1 lata (350 ml)', { sugars_100g: 10.9, sodium_mg_100g: 10, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Pepsi Black (zero)', 'Pepsi', 'beverages', 0, 0, 0, 0, 350, '1 lata (350 ml)', { sugars_100g: 0, sodium_mg_100g: 16, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Guaraná Antarctica Original', 'Guaraná Antarctica', 'beverages', 37, 0, 9.2, 0, 350, '1 lata (350 ml)', { sugars_100g: 9.2, sodium_mg_100g: 12, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }, { label: '1 garrafa (2 L)', weight_g: 2000 }] }),
  L('Refrigerante Guaraná Antarctica Zero Açúcar', 'Guaraná Antarctica', 'beverages', 0, 0, 0, 0, 350, '1 lata (350 ml)', { sugars_100g: 0, sodium_mg_100g: 15, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Fanta Laranja', 'Fanta', 'beverages', 47, 0, 11.7, 0, 350, '1 lata (350 ml)', { sugars_100g: 11.7, sodium_mg_100g: 12, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Fanta Uva', 'Fanta', 'beverages', 48, 0, 12, 0, 350, '1 lata (350 ml)', { sugars_100g: 12, sodium_mg_100g: 12, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Sprite Original', 'Sprite', 'beverages', 39, 0, 9.8, 0, 350, '1 lata (350 ml)', { sugars_100g: 9.8, sodium_mg_100g: 15, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Sprite Zero Açúcar', 'Sprite', 'beverages', 0, 0, 0, 0, 350, '1 lata (350 ml)', { sugars_100g: 0, sodium_mg_100g: 18, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Schweppes Tônica', 'Schweppes', 'beverages', 38, 0, 9.4, 0, 350, '1 lata (350 ml)', { sugars_100g: 9.4, sodium_mg_100g: 10, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Schweppes Citrus', 'Schweppes', 'beverages', 40, 0, 10, 0, 350, '1 lata (350 ml)', { sugars_100g: 10, sodium_mg_100g: 15, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }] }),
  L('Refrigerante Soda Limonada Antarctica', 'Antarctica', 'beverages', 40, 0, 10, 0, 350, '1 lata (350 ml)', { sugars_100g: 10, sodium_mg_100g: 10, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Dolly Guaraná', 'Dolly', 'beverages', 40, 0, 10, 0, 350, '1 lata (350 ml)', { sugars_100g: 10, sodium_mg_100g: 15, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refrigerante Convenção Guaraná', 'Convenção', 'beverages', 41, 0, 10.2, 0, 350, '1 lata (350 ml)', { sugars_100g: 10.2, sodium_mg_100g: 12, tags: REFRI, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }] }),

  // ===================== ISOTÔNICOS, SUCOS E ÁGUAS =====================
  L('Isotônico Gatorade Laranja', 'Gatorade', 'beverages', 25, 0, 6.2, 0, 500, '1 garrafa (500 ml)', { sugars_100g: 6.2, sodium_mg_100g: 45, tags: ['isotonico', 'bebida'], portions: [{ label: '1 garrafa (500 ml)', weight_g: 500 }, { label: '1 copo (250 ml)', weight_g: 250 }] }),
  L('Isotônico Gatorade Limão', 'Gatorade', 'beverages', 25, 0, 6.2, 0, 500, '1 garrafa (500 ml)', { sugars_100g: 6.2, sodium_mg_100g: 45, tags: ['isotonico', 'bebida'], portions: [{ label: '1 garrafa (500 ml)', weight_g: 500 }] }),
  L('Isotônico Powerade Laranja', 'Powerade', 'beverages', 24, 0, 6, 0, 500, '1 garrafa (500 ml)', { sugars_100g: 6, sodium_mg_100g: 45, tags: ['isotonico', 'bebida'], portions: [{ label: '1 garrafa (500 ml)', weight_g: 500 }] }),
  L('Suco Del Valle Néctar de Pêssego', 'Del Valle', 'beverages', 41, 0, 10.3, 0, 290, '1 lata (290 ml)', { sugars_100g: 10.3, sodium_mg_100g: 10, tags: ['suco', 'bebida'], portions: [{ label: '1 lata (290 ml)', weight_g: 290 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Suco Del Valle Néctar de Uva', 'Del Valle', 'beverages', 45, 0, 11.2, 0, 290, '1 lata (290 ml)', { sugars_100g: 11.2, sodium_mg_100g: 10, tags: ['suco', 'bebida'], portions: [{ label: '1 lata (290 ml)', weight_g: 290 }, { label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Refresco Kapo Uva (caixinha)', 'Kapo', 'beverages', 36, 0, 8.5, 0, 200, '1 caixinha (200 ml)', { sugars_100g: 8.5, sodium_mg_100g: 10, tags: ['suco', 'bebida'], portions: [{ label: '1 caixinha (200 ml)', weight_g: 200 }] }),
  L('Refresco Kapo Laranja (caixinha)', 'Kapo', 'beverages', 35, 0, 8.5, 0, 200, '1 caixinha (200 ml)', { sugars_100g: 8.5, sodium_mg_100g: 10, tags: ['suco', 'bebida'], portions: [{ label: '1 caixinha (200 ml)', weight_g: 200 }] }),
  L('Água de coco (Kero Coco)', 'Kero Coco', 'beverages', 22, 0.5, 4.5, 0.2, 200, '1 copo (200 ml)', { sugars_100g: 4.5, sodium_mg_100g: 20, tags: ['bebida', 'hidratacao'], portions: [{ label: '1 copo (200 ml)', weight_g: 200 }, { label: '1 garrafa (300 ml)', weight_g: 300 }] }),
  L('Água mineral Crystal sem gás', 'Crystal', 'beverages', 0, 0, 0, 0, 500, '1 garrafa (500 ml)', { sugars_100g: 0, sodium_mg_100g: 0, tags: ['bebida', 'hidratacao'], prep_state: 'prepared', portions: [{ label: '1 copo (200 ml)', weight_g: 200 }, { label: '1 garrafa (500 ml)', weight_g: 500 }] }),

  // ===================== ACHOCOLATADOS EM PÓ =====================
  L('Achocolatado em pó Nescau', 'Nescau', 'beverages', 400, 6.5, 83, 4.2, 20, '2 colheres de sopa (20 g)', { sugars_100g: 78, sodium_mg_100g: 60, prep_state: 'dry', tags: ['achocolatado'], portions: [{ label: '2 colheres de sopa (20 g)', weight_g: 20 }, { label: '1 colher de sopa (10 g)', weight_g: 10 }] }),
  L('Achocolatado em pó Toddy', 'Toddy', 'beverages', 380, 2, 90, 1.5, 20, '2 colheres de sopa (20 g)', { sugars_100g: 80, sodium_mg_100g: 70, prep_state: 'dry', tags: ['achocolatado'], portions: [{ label: '2 colheres de sopa (20 g)', weight_g: 20 }] }),
  L('Achocolatado em pó Ovomaltine', 'Ovomaltine', 'beverages', 390, 3.5, 90, 1.5, 20, '2 colheres de sopa (20 g)', { sugars_100g: 76, sodium_mg_100g: 80, prep_state: 'dry', tags: ['achocolatado'], portions: [{ label: '2 colheres de sopa (20 g)', weight_g: 20 }] }),
  L('Achocolatado em pó Nesquik', 'Nesquik', 'beverages', 400, 3.5, 86, 4.5, 20, '2 colheres de sopa (20 g)', { sugars_100g: 80, sodium_mg_100g: 60, prep_state: 'dry', tags: ['achocolatado'], portions: [{ label: '2 colheres de sopa (20 g)', weight_g: 20 }] }),

  // ===================== SALGADINHOS / SNACKS =====================
  L('Salgadinho Doritos Queijo Nacho', 'Doritos', 'processed', 506, 6.4, 65, 24, 25, '1 porção (25 g)', { saturated_fat_100g: 3.7, fiber_100g: 2, sugars_100g: 2.1, sodium_mg_100g: 576, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (140 g)', weight_g: 140 }] }),
  L('Salgadinho Doritos Original (sabor sal)', 'Doritos', 'processed', 480, 5.2, 56, 25.6, 25, '1 porção (25 g)', { sodium_mg_100g: 560, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (140 g)', weight_g: 140 }] }),
  L('Salgadinho Ruffles Original (batata ondulada)', 'Ruffles', 'processed', 533, 5.1, 47, 35, 25, '1 porção (25 g)', { sodium_mg_100g: 540, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (115 g)', weight_g: 115 }] }),
  L('Salgadinho Ruffles Cebola e Salsa', 'Ruffles', 'processed', 530, 5.5, 49, 34, 25, '1 porção (25 g)', { sodium_mg_100g: 560, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }] }),
  L('Salgadinho Cheetos Lua Cheia Original', 'Cheetos', 'processed', 553, 6.3, 54, 33, 25, '1 porção (25 g)', { sodium_mg_100g: 700, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (140 g)', weight_g: 140 }] }),
  L('Salgadinho Fandangos Presunto', 'Fandangos', 'processed', 506, 5.8, 58, 28, 25, '1 porção (25 g)', { sodium_mg_100g: 690, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (140 g)', weight_g: 140 }] }),
  L('Batata Pringles Original', 'Pringles', 'processed', 528, 4.4, 56, 32, 30, '1 porção (30 g)', { sodium_mg_100g: 610, tags: SNACK, portions: [{ label: '1 porção (30 g)', weight_g: 30 }, { label: '1 tubo (114 g)', weight_g: 114 }] }),
  L('Batata Lay\'s Clássica', 'Lay\'s', 'processed', 536, 6, 53, 34, 25, '1 porção (25 g)', { sodium_mg_100g: 520, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (85 g)', weight_g: 85 }] }),
  L('Salgadinho Baconzitos', 'Baconzitos', 'processed', 495, 6.3, 56, 27, 25, '1 porção (25 g)', { sodium_mg_100g: 700, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (140 g)', weight_g: 140 }] }),
  L('Salgadinho Cebolitos', 'Cebolitos', 'processed', 498, 5.5, 57, 27, 25, '1 porção (25 g)', { sodium_mg_100g: 680, tags: SNACK, portions: [{ label: '1 porção (25 g)', weight_g: 25 }, { label: '1 pacote (140 g)', weight_g: 140 }] }),

  // ===================== BISCOITOS =====================
  L('Biscoito Oreo Original', 'Oreo', 'processed', 462, 4.3, 70, 18, 36, '3 biscoitos (36 g)', { sugars_100g: 38, sodium_mg_100g: 380, tags: BISCOITO, portions: [{ label: '3 biscoitos (36 g)', weight_g: 36 }, { label: '1 pacote (90 g)', weight_g: 90 }] }),
  L('Biscoito Trakinas Chocolate', 'Trakinas', 'processed', 473, 5.3, 73.3, 18.3, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 320, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }, { label: '1 pacote (126 g)', weight_g: 126 }] }),
  L('Biscoito Passatempo Chocolate', 'Passatempo', 'processed', 470, 5.6, 72, 17, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 330, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Negresco', 'Negresco', 'processed', 480, 5, 71, 19, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 340, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Club Social Original', 'Club Social', 'processed', 488, 8.2, 61, 23, 30, '2 biscoitos (30 g)', { sodium_mg_100g: 560, tags: BISCOITO, portions: [{ label: '2 biscoitos (30 g)', weight_g: 30 }, { label: '1 pacote (138 g)', weight_g: 138 }] }),
  L('Biscoito Bis Chocolate (Lacta)', 'Bis', 'processed', 520, 4.3, 65, 27, 20, '2 unidades (20 g)', { sodium_mg_100g: 160, tags: BISCOITO, portions: [{ label: '2 unidades (20 g)', weight_g: 20 }, { label: '1 pacote (126 g)', weight_g: 126 }] }),
  L('Biscoito Tostines Maisena', 'Tostines', 'processed', 440, 7, 74, 12, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 380, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Cream Cracker Isabela', 'Isabela', 'processed', 460, 9, 67, 17, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 600, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Wafer Bauducco Chocolate', 'Bauducco', 'processed', 520, 5.5, 60, 29, 30, '3 unidades (30 g)', { sodium_mg_100g: 220, tags: BISCOITO, portions: [{ label: '3 unidades (30 g)', weight_g: 30 }] }),

  // ===================== CHOCOLATES E DOCES =====================
  L('Chocolate ao leite Lacta', 'Lacta', 'processed', 540, 7, 59, 30, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 80, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate ao leite Nestlé', 'Nestlé', 'processed', 540, 7.4, 59, 30.5, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 80, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate ao leite Garoto', 'Garoto', 'processed', 535, 7, 60, 30, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 80, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate Amaro Lacta 40% cacau', 'Lacta', 'processed', 528, 5.6, 56, 29.6, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 60, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate Diamante Negro', 'Lacta', 'processed', 520, 4, 65, 26, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 70, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate Laka Branco', 'Lacta', 'processed', 540, 5.6, 60, 30.8, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 80, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate KitKat', 'Nestlé', 'processed', 512, 6.4, 61, 26, 41.5, '1 barra (41,5 g)', { sodium_mg_100g: 90, tags: DOCE, portions: [{ label: '1 barra (41,5 g)', weight_g: 41.5 }, { label: '1 wafer (20 g)', weight_g: 20 }] }),
  L('Chocolate Kinder Bueno', 'Kinder', 'processed', 572, 8.6, 49, 37.5, 43, '1 pacote (43 g)', { sodium_mg_100g: 120, tags: DOCE, portions: [{ label: '1 pacote (43 g)', weight_g: 43 }, { label: '1 barra (21,5 g)', weight_g: 21.5 }] }),
  L('Bombom Ferrero Rocher', 'Ferrero Rocher', 'processed', 604, 8.2, 44, 43, 12.5, '1 bombom (12,5 g)', { sodium_mg_100g: 60, tags: DOCE, portions: [{ label: '1 bombom (12,5 g)', weight_g: 12.5 }] }),
  L('Chocolate Snickers', 'Snickers', 'processed', 473, 8.7, 60, 22.2, 45, '1 barra (45 g)', { sodium_mg_100g: 220, tags: DOCE, portions: [{ label: '1 barra (45 g)', weight_g: 45 }, { label: '1/2 barra (22,5 g)', weight_g: 22.5 }] }),
  L('Chocolate Twix', 'Twix', 'processed', 496, 4.9, 64, 24, 45, '1 pacote (45 g)', { sodium_mg_100g: 200, tags: DOCE, portions: [{ label: '1 pacote (45 g)', weight_g: 45 }] }),
  L('Chocolate M&M\'s Ao Leite', 'M&M\'s', 'processed', 492, 4.8, 71, 21, 45, '1 pacote (45 g)', { sodium_mg_100g: 70, tags: DOCE, portions: [{ label: '1 pacote (45 g)', weight_g: 45 }, { label: '1 punhado (20 g)', weight_g: 20 }] }),
  L('Chocolate Milka Ao Leite', 'Milka', 'processed', 530, 6.6, 58, 30, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 80, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }] }),
  L('Chocolate Hershey\'s Ao Leite', 'Hershey\'s', 'processed', 535, 7, 59, 30, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 80, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Bala Mentos Menta', 'Mentos', 'processed', 395, 0, 98, 0, 3, '1 unidade (3 g)', { sugars_100g: 70, sodium_mg_100g: 20, tags: ['doce', 'bala'], portions: [{ label: '1 unidade (3 g)', weight_g: 3 }, { label: '1 pacote (37,5 g)', weight_g: 37.5 }] }),

  // ===================== FAST FOOD E PRATOS PRONTOS =====================
  L('Big Mac (McDonald\'s)', 'McDonald\'s', 'ready_meals', 228, 11.6, 18.1, 11.6, 232, '1 sanduíche (232 g)', { sodium_mg_100g: 460, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 sanduíche (232 g)', weight_g: 232 }] }),
  L('Whopper (Burger King)', 'Burger King', 'ready_meals', 234, 11, 18.9, 14.3, 270, '1 sanduíche (270 g)', { sodium_mg_100g: 400, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 sanduíche (270 g)', weight_g: 270 }] }),
  L('McChicken (McDonald\'s)', 'McDonald\'s', 'ready_meals', 250, 10, 22, 13, 180, '1 sanduíche (180 g)', { sodium_mg_100g: 500, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 sanduíche (180 g)', weight_g: 180 }] }),
  L('Cheeseburger (McDonald\'s)', 'McDonald\'s', 'ready_meals', 270, 13, 23, 14, 120, '1 sanduíche (120 g)', { sodium_mg_100g: 620, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 sanduíche (120 g)', weight_g: 120 }] }),
  L('Chicken McNuggets (McDonald\'s)', 'McDonald\'s', 'ready_meals', 250, 15, 13, 15, 102, '6 unidades (102 g)', { sodium_mg_100g: 550, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 unidade (17 g)', weight_g: 17 }, { label: '6 unidades (102 g)', weight_g: 102 }, { label: '10 unidades (170 g)', weight_g: 170 }] }),
  L('Pizza de calabresa (fatia)', 'Pizzaria', 'ready_meals', 270, 11, 30, 11, 100, '1 fatia (100 g)', { sodium_mg_100g: 560, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 fatia (100 g)', weight_g: 100 }, { label: '2 fatias (200 g)', weight_g: 200 }] }),
  L('Pizza margherita (fatia)', 'Pizzaria', 'ready_meals', 250, 10, 31, 9, 100, '1 fatia (100 g)', { sodium_mg_100g: 520, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 fatia (100 g)', weight_g: 100 }, { label: '2 fatias (200 g)', weight_g: 200 }] }),
  L('Hot dog completo', 'Lanchonete', 'ready_meals', 290, 10, 26, 16, 150, '1 unidade (150 g)', { sodium_mg_100g: 700, prep_state: 'prepared', tags: FAST, portions: [{ label: '1 unidade (150 g)', weight_g: 150 }] }),
  L('Coxinha de frango', 'Salgados', 'ready_meals', 260, 9, 25, 14, 80, '1 unidade (80 g)', { sodium_mg_100g: 480, prep_state: 'fried', tags: ['salgado', 'lanche'], portions: [{ label: '1 unidade (80 g)', weight_g: 80 }] }),
  L('Pastel de carne', 'Salgados', 'ready_meals', 300, 9, 28, 17, 100, '1 unidade (100 g)', { sodium_mg_100g: 520, prep_state: 'fried', tags: ['salgado', 'lanche'], portions: [{ label: '1 unidade (100 g)', weight_g: 100 }] }),
  L('Pão de queijo assado', 'Padaria', 'ready_meals', 330, 7, 37, 17, 25, '1 unidade (25 g)', { sodium_mg_100g: 380, prep_state: 'baked', tags: ['lanche', 'padaria'], allergens: ['leite', 'lactose', 'ovo'], portions: [{ label: '1 unidade (25 g)', weight_g: 25 }, { label: '3 unidades (75 g)', weight_g: 75 }] }),
  L('Açaí na tigela (polpa, banana e granola)', 'Açaí', 'ready_meals', 130, 2.5, 22, 4, 300, '1 tigela (300 g)', { sodium_mg_100g: 20, prep_state: 'prepared', tags: ['acai', 'lanche'], portions: [{ label: '1 tigela média (300 g)', weight_g: 300 }, { label: '1 copo (200 g)', weight_g: 200 }] }),

  // ===================== PÃES E BOLOS INDUSTRIALIZADOS =====================
  L('Pão de forma branco (Wickbold)', 'Wickbold', 'processed', 270, 8.5, 50, 3.5, 25, '1 fatia (25 g)', { sodium_mg_100g: 480, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de forma integral Wickbold 100% Integral', 'Wickbold', 'processed', 250, 11, 42, 3.5, 25, '1 fatia (25 g)', { fiber_100g: 6, sodium_mg_100g: 420, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Bolo de chocolate com cobertura (Bauducco)', 'Bauducco', 'processed', 400, 6, 55, 17, 60, '1 fatia (60 g)', { sodium_mg_100g: 250, prep_state: 'baked', tags: ['bolo', 'doce'], allergens: ['gluten', 'leite', 'lactose', 'ovo'], portions: [{ label: '1 fatia (60 g)', weight_g: 60 }] }),

  // ===================== LATICÍNIOS INDUSTRIALIZADOS =====================
  L('Leite condensado Moça', 'Nestlé Moça', 'dairy', 321, 7.9, 56, 7.6, 20, '1 colher de sopa (20 g)', { sodium_mg_100g: 110, allergens: ['leite', 'lactose'], tags: ['leite_condensado', 'doce'], portions: [{ label: '1 colher de sopa (20 g)', weight_g: 20 }, { label: '1/2 caixa (197 g)', weight_g: 197 }] }),
  L('Leite em pó integral Ninho', 'Nestlé Ninho', 'dairy', 500, 26, 38, 26, 25, '2 colheres de sopa (25 g)', { sodium_mg_100g: 300, prep_state: 'dry', allergens: ['leite', 'lactose'], tags: ['leite_em_po'], portions: [{ label: '2 colheres de sopa (25 g)', weight_g: 25 }] }),
  L('Requeijão cremoso Catupiry Original', 'Catupiry', 'dairy', 260, 7.5, 3.2, 24.5, 30, '1 colher de sopa (30 g)', { sodium_mg_100g: 500, allergens: ['leite', 'lactose'], portions: [{ label: '1 colher de sopa (30 g)', weight_g: 30 }] }),
  L('Cream cheese Philadelphia', 'Philadelphia', 'dairy', 250, 6, 4, 24, 30, '1 colher de sopa (30 g)', { sodium_mg_100g: 300, allergens: ['leite', 'lactose'], portions: [{ label: '1 colher de sopa (30 g)', weight_g: 30 }] }),
  L('Manteiga com sal Aviação', 'Aviação', 'dairy', 740, 0.6, 0.6, 82, 10, '1 colher de chá (10 g)', { sodium_mg_100g: 500, allergens: ['leite', 'lactose'], portions: [{ label: '1 colher de chá (10 g)', weight_g: 10 }, { label: '1 ponta de faca (5 g)', weight_g: 5 }] }),
  L('Leite fermentado Yakult', 'Yakult', 'dairy', 66, 1.2, 14.5, 0.1, 65, '1 frasco (65 ml)', { sugars_100g: 13, sodium_mg_100g: 25, allergens: ['leite', 'lactose'], portions: [{ label: '1 frasco (65 ml)', weight_g: 65 }] }),
  L('Queijo processado Polenguinho', 'Polenghi', 'dairy', 250, 9, 5, 22, 20, '1 unidade (20 g)', { sodium_mg_100g: 700, allergens: ['leite', 'lactose'], portions: [{ label: '1 unidade (20 g)', weight_g: 20 }] }),

  // ===================== EMBUTIDOS =====================
  L('Salsicha Sadia (hot dog)', 'Sadia', 'processed', 212, 15, 2, 16, 50, '1 unidade (50 g)', { sodium_mg_100g: 850, tags: ['embutido'], portions: [{ label: '1 unidade (50 g)', weight_g: 50 }] }),
  L('Linguiça calabresa Sadia', 'Sadia', 'processed', 332, 17.6, 2, 28, 80, '1 gomo (80 g)', { sodium_mg_100g: 800, tags: ['embutido'], portions: [{ label: '1 gomo (80 g)', weight_g: 80 }] }),
  L('Presunto cozido Sadia fatiado', 'Sadia', 'processed', 94, 16, 0.8, 3, 30, '2 fatias (30 g)', { sodium_mg_100g: 900, tags: ['embutido'], portions: [{ label: '2 fatias (30 g)', weight_g: 30 }] }),
  L('Mortadela Seara', 'Seara', 'processed', 270, 13, 2, 24, 30, '2 fatias (30 g)', { sodium_mg_100g: 950, tags: ['embutido'], portions: [{ label: '2 fatias (30 g)', weight_g: 30 }] }),
  L('Bacon Sadia', 'Sadia', 'processed', 350, 15, 0.5, 32, 30, '2 fatias (30 g)', { sodium_mg_100g: 800, tags: ['embutido'], portions: [{ label: '2 fatias (30 g)', weight_g: 30 }] }),
  L('Nuggets de frango Sadia', 'Sadia', 'processed', 225, 13.8, 19.2, 10.8, 100, '5 unidades (100 g)', { sodium_mg_100g: 600, tags: ['embutido', 'congelado'], portions: [{ label: '1 unidade (20 g)', weight_g: 20 }, { label: '5 unidades (100 g)', weight_g: 100 }] }),
  L('Hambúrguer bovino Sadia', 'Sadia', 'processed', 281, 18.8, 3.8, 21.9, 80, '1 unidade (80 g)', { sodium_mg_100g: 600, tags: ['embutido', 'congelado'], portions: [{ label: '1 unidade (80 g)', weight_g: 80 }] }),
  L('Lasanha à bolonhesa Sadia', 'Sadia', 'ready_meals', 150, 7.5, 15, 6.5, 300, '1 porção (300 g)', { sodium_mg_100g: 480, prep_state: 'prepared', tags: ['congelado', 'prato_pronto'], allergens: ['gluten', 'leite', 'lactose'], portions: [{ label: '1 porção (300 g)', weight_g: 300 }] }),

  // ===================== MOLHOS E CONDIMENTOS =====================
  L('Maionese Hellmann\'s Tradicional', 'Hellmann\'s', 'processed', 333, 0, 7.5, 33.3, 12, '1 colher de sopa (12 g)', { sodium_mg_100g: 1100, tags: ['molho'], allergens: ['ovo'], portions: [{ label: '1 colher de sopa (12 g)', weight_g: 12 }, { label: '1 colher de chá (4 g)', weight_g: 4 }] }),
  L('Ketchup Heinz', 'Heinz', 'processed', 92, 1.7, 20, 0, 12, '1 colher de sopa (12 g)', { sugars_100g: 20, sodium_mg_100g: 1100, tags: ['molho'], portions: [{ label: '1 colher de sopa (12 g)', weight_g: 12 }] }),
  L('Molho de tomate Quero', 'Quero', 'processed', 40, 1.5, 7, 0.5, 30, '2 colheres de sopa (30 g)', { sodium_mg_100g: 420, tags: ['molho'], portions: [{ label: '2 colheres de sopa (30 g)', weight_g: 30 }, { label: '1/2 sachê (170 g)', weight_g: 170 }] }),

  // ===================== SUPLEMENTOS =====================
  L('Whey protein concentrado (pó)', 'Suplementos', 'supplements', 380, 75, 10, 6, 30, '1 dose (30 g)', { sodium_mg_100g: 150, prep_state: 'dry', tags: ['suplemento', 'whey'], portions: [{ label: '1 dose (30 g)', weight_g: 30 }, { label: '1 scoop (30 g)', weight_g: 30 }] }),
  L('Whey protein isolado (pó)', 'Suplementos', 'supplements', 370, 86, 3, 2, 30, '1 dose (30 g)', { sodium_mg_100g: 150, prep_state: 'dry', tags: ['suplemento', 'whey'], portions: [{ label: '1 dose (30 g)', weight_g: 30 }] }),
  L('Maltodextrina (pó)', 'Suplementos', 'supplements', 380, 0, 95, 0, 30, '1 dose (30 g)', { sodium_mg_100g: 10, prep_state: 'dry', tags: ['suplemento', 'carboidrato'], portions: [{ label: '1 dose (30 g)', weight_g: 30 }] }),
  L('Barra de proteína (média)', 'Suplementos', 'supplements', 380, 30, 40, 10, 45, '1 barra (45 g)', { sodium_mg_100g: 200, prep_state: 'processed', tags: ['suplemento', 'barra'], allergens: ['leite', 'lactose', 'soja'], portions: [{ label: '1 barra (45 g)', weight_g: 45 }] }),

  // ===================== BEBIDAS ALCOÓLICAS =====================
  L('Cerveja Heineken', 'Heineken', 'beverages', 42, 0.4, 3.3, 0, 350, '1 lata (350 ml)', { sodium_mg_100g: 4, tags: ALCOOL, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }, { label: '1 long neck (330 ml)', weight_g: 330 }] }),
  L('Cerveja Brahma', 'Brahma', 'beverages', 40, 0.4, 3.1, 0, 350, '1 lata (350 ml)', { sodium_mg_100g: 4, tags: ALCOOL, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }] }),
  L('Cerveja Skol', 'Skol', 'beverages', 41, 0.4, 3.2, 0, 350, '1 lata (350 ml)', { sodium_mg_100g: 4, tags: ALCOOL, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }] }),
  L('Cerveja Antarctica', 'Antarctica', 'beverages', 40, 0.4, 3, 0, 350, '1 lata (350 ml)', { sodium_mg_100g: 4, tags: ALCOOL, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }] }),
  L('Cerveja Budweiser', 'Budweiser', 'beverages', 42, 0.4, 3.3, 0, 350, '1 lata (350 ml)', { sodium_mg_100g: 4, tags: ALCOOL, portions: [{ label: '1 lata (350 ml)', weight_g: 350 }] }),
  L('Cerveja Corona', 'Corona', 'beverages', 45, 0.4, 3.6, 0, 330, '1 long neck (330 ml)', { sodium_mg_100g: 4, tags: ALCOOL, portions: [{ label: '1 long neck (330 ml)', weight_g: 330 }] }),
  L('Cerveja Stella Artois', 'Stella Artois', 'beverages', 43, 0.4, 3.4, 0, 330, '1 long neck (330 ml)', { sodium_mg_100g: 4, tags: ALCOOL, portions: [{ label: '1 long neck (330 ml)', weight_g: 330 }] }),
  L('Vodka Absolut Original', 'Absolut', 'beverages', 231, 0, 0, 0, 50, '1 dose (50 ml)', { sodium_mg_100g: 1, prep_state: 'processed', tags: ALCOOL, portions: [{ label: '1 dose (50 ml)', weight_g: 50 }] }),
  L('Whisky Johnnie Walker Red Label', 'Johnnie Walker', 'beverages', 250, 0, 0, 0, 50, '1 dose (50 ml)', { sodium_mg_100g: 1, prep_state: 'processed', tags: ALCOOL, portions: [{ label: '1 dose (50 ml)', weight_g: 50 }] }),
  L('Vinho tinto seco', 'Vinho', 'beverages', 85, 0.1, 2.6, 0, 150, '1 taça (150 ml)', { sodium_mg_100g: 4, prep_state: 'processed', tags: ALCOOL, portions: [{ label: '1 taça (150 ml)', weight_g: 150 }, { label: '1 cálice (100 ml)', weight_g: 100 }] }),
  L('Cachaça 51', '51', 'beverages', 216, 0, 0, 0, 50, '1 dose (50 ml)', { sodium_mg_100g: 1, prep_state: 'processed', tags: ALCOOL, portions: [{ label: '1 dose (50 ml)', weight_g: 50 }] }),

  // ===================== SORVETES =====================
  L('Sorvete Kibon Cremosíssimo Napolitano', 'Kibon', 'processed', 171, 2.1, 26, 6.6, 60, '1 bola (60 g)', { sodium_mg_100g: 70, allergens: ['leite', 'lactose'], tags: ['sorvete', 'doce'], portions: [{ label: '1 bola (60 g)', weight_g: 60 }, { label: '1 pote (1,5 L ≈ 900 g)', weight_g: 900 }] }),
  L('Sorvete Magnum Clássico (ao leite)', 'Magnum', 'processed', 290, 3.5, 28, 18, 80, '1 unidade (80 g)', { sodium_mg_100g: 60, allergens: ['leite', 'lactose', 'soja'], tags: ['sorvete', 'doce'], portions: [{ label: '1 unidade (80 g)', weight_g: 80 }] }),
  L('Sorvete Cornetto Crocante', 'Kibon', 'processed', 318, 3.5, 39, 16, 75, '1 unidade (75 g)', { sodium_mg_100g: 60, allergens: ['leite', 'lactose', 'gluten', 'soja'], tags: ['sorvete', 'doce'], portions: [{ label: '1 unidade (75 g)', weight_g: 75 }] }),

  // ===================== EXTRAS VERIFICADOS (rótulos BR / Open Food Facts) =====================
  // Biscoitos
  L('Biscoito Passatempo Leite', 'Passatempo', 'processed', 457, 8.7, 73.3, 13.7, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 330, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Passatempo Fininho', 'Passatempo', 'processed', 452, 5.9, 74, 14, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 330, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Passatempo Leite Maltado', 'Passatempo', 'processed', 440, 9, 73.3, 12, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 340, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Negresco Nevado sabor Duplo Baunilha', 'Negresco', 'processed', 482, 6, 71, 19, 30, '3 biscoitos (30 g)', { sodium_mg_100g: 340, tags: BISCOITO, portions: [{ label: '3 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Club Social Integral Tradicional', 'Club Social', 'processed', 407, 6.7, 66, 13, 30, '2 biscoitos (30 g)', { fiber_100g: 5, sodium_mg_100g: 480, tags: BISCOITO, portions: [{ label: '2 biscoitos (30 g)', weight_g: 30 }] }),
  L('Biscoito Club Social Snack Pizza Marguerita', 'Club Social', 'processed', 478, 8.2, 63, 21, 30, '2 biscoitos (30 g)', { sodium_mg_100g: 620, tags: BISCOITO, portions: [{ label: '2 biscoitos (30 g)', weight_g: 30 }] }),
  // Chocolates
  L('Chocolate Talento Castanha-do-Pará', 'Garoto', 'processed', 563, 6.3, 56.3, 34.4, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 70, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate Talento Amêndoas e Passas', 'Garoto', 'processed', 528, 6.8, 56, 30.8, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 60, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Chocolate Laka Caramelo', 'Lacta', 'processed', 520, 3.6, 64, 28.4, 20, '2 quadradinhos (20 g)', { sodium_mg_100g: 80, tags: DOCE, portions: [{ label: '2 quadradinhos (20 g)', weight_g: 20 }, { label: '1 barra (80 g)', weight_g: 80 }] }),
  L('Bombom Ferrero Rocher Branco', 'Ferrero Rocher', 'processed', 615, 9.2, 45, 43, 12.5, '1 bombom (12,5 g)', { sodium_mg_100g: 60, tags: DOCE, portions: [{ label: '1 bombom (12,5 g)', weight_g: 12.5 }] }),
  // Sorvetes
  L('Sorvete Kibon Cremosíssimo Flocos', 'Kibon', 'processed', 182, 2.2, 26.7, 7.3, 60, '1 bola (60 g)', { sodium_mg_100g: 70, allergens: ['leite', 'lactose'], tags: ['sorvete', 'doce'], portions: [{ label: '1 bola (60 g)', weight_g: 60 }] }),
  L('Picolé Kibon Brigadeiro', 'Kibon', 'processed', 335, 2.3, 38.5, 19.2, 65, '1 unidade (65 g)', { sodium_mg_100g: 60, allergens: ['leite', 'lactose'], tags: ['sorvete', 'doce'], portions: [{ label: '1 unidade (65 g)', weight_g: 65 }] }),
  L('Sorvete Bacio di Latte Brownie', 'Bacio di Latte', 'processed', 247, 4.5, 28.3, 12.3, 60, '1 bola (60 g)', { sodium_mg_100g: 60, allergens: ['leite', 'lactose', 'gluten', 'ovo'], tags: ['sorvete', 'doce'], portions: [{ label: '1 bola (60 g)', weight_g: 60 }] }),
  // Pães, bolos e panificados
  L('Pão de hambúrguer com gergelim Wickbold', 'Wickbold', 'processed', 288, 11, 52, 4, 50, '1 unidade (50 g)', { sodium_mg_100g: 430, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 unidade (50 g)', weight_g: 50 }] }),
  L('Pão Wickbold Forno 5 Zeros (integral)', 'Wickbold', 'processed', 218, 12, 40, 1, 25, '1 fatia (25 g)', { fiber_100g: 7, sodium_mg_100g: 380, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }] }),
  L('Bisnaguinha Pullman', 'Pullman', 'processed', 302, 9.6, 56, 4.2, 20, '1 unidade (20 g)', { sodium_mg_100g: 480, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten', 'leite', 'lactose'], portions: [{ label: '1 unidade (20 g)', weight_g: 20 }, { label: '3 unidades (60 g)', weight_g: 60 }] }),
  L('Pão Nutrella Frutas, Grãos e Castanhas', 'Nutrella', 'processed', 284, 12.2, 44, 6.6, 25, '1 fatia (25 g)', { fiber_100g: 6, sodium_mg_100g: 400, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten', 'castanhas'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }] }),
  L('Pão de sanduíche integral Seven Boys', 'Seven Boys', 'processed', 240, 11, 42, 3.1, 25, '1 fatia (25 g)', { fiber_100g: 6, sodium_mg_100g: 420, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }] }),
  L('Pão Pullman Artesano Original', 'Pullman', 'processed', 250, 8.4, 48, 2.6, 25, '1 fatia (25 g)', { sodium_mg_100g: 440, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }] }),
  L('Rocambole Bauducco Baunilha com Chocolate', 'Bauducco', 'processed', 419, 5.3, 59, 18, 60, '1 fatia (60 g)', { sodium_mg_100g: 230, prep_state: 'baked', tags: ['bolo', 'doce'], allergens: ['gluten', 'leite', 'lactose', 'ovo'], portions: [{ label: '1 fatia (60 g)', weight_g: 60 }] }),
  L('Chocottone Bauducco com recheio sabor Mousse', 'Bauducco', 'processed', 405, 6.7, 54, 18, 60, '1 fatia (60 g)', { sodium_mg_100g: 220, prep_state: 'baked', tags: ['bolo', 'doce'], allergens: ['gluten', 'leite', 'lactose', 'ovo'], portions: [{ label: '1 fatia (60 g)', weight_g: 60 }] }),
  L('Chocolomba Bauducco Trufa', 'Bauducco', 'processed', 360, 5.2, 48.3, 16, 40, '1 unidade (40 g)', { sodium_mg_100g: 210, prep_state: 'baked', tags: ['bolo', 'doce'], allergens: ['gluten', 'leite', 'lactose', 'ovo'], portions: [{ label: '1 unidade (40 g)', weight_g: 40 }] }),
  L('Bolinho Bauducco Laranja', 'Bauducco', 'processed', 403, 5.5, 52.5, 19, 40, '1 unidade (40 g)', { sodium_mg_100g: 230, prep_state: 'baked', tags: ['bolo', 'doce'], allergens: ['gluten', 'leite', 'lactose', 'ovo'], portions: [{ label: '1 unidade (40 g)', weight_g: 40 }] }),
  // Laticínios
  L('Iogurte Itambé Grego Tradicional', 'Itambé', 'dairy', 138, 3.4, 15.6, 6.6, 120, '1 pote (120 g)', { sodium_mg_100g: 60, allergens: ['leite', 'lactose'], tags: ['iogurte'], portions: [{ label: '1 pote (120 g)', weight_g: 120 }] }),
  L('Iogurte Itambé Natural Integral', 'Itambé', 'dairy', 69, 4.1, 4, 4.1, 170, '1 pote (170 g)', { sodium_mg_100g: 50, allergens: ['leite', 'lactose'], tags: ['iogurte'], portions: [{ label: '1 pote (170 g)', weight_g: 170 }] }),
  L('Iogurte Danone Natural Zero Lactose', 'Danone', 'dairy', 56, 6.3, 5.4, 1, 100, '1 pote (100 g)', { sodium_mg_100g: 50, allergens: ['leite', 'lactose'], tags: ['iogurte'], portions: [{ label: '1 pote (100 g)', weight_g: 100 }] }),
  L('Iogurte Danone Mais Proteínas Morango', 'Danone', 'dairy', 47, 4.5, 5.5, 0.6, 100, '1 pote (100 g)', { sodium_mg_100g: 45, allergens: ['leite', 'lactose'], tags: ['iogurte'], portions: [{ label: '1 pote (100 g)', weight_g: 100 }] }),
  L('Danoninho Bom Dia Morango com Aveia', 'Danone', 'dairy', 93, 3.3, 12.2, 3.4, 110, '1 pote (110 g)', { sodium_mg_100g: 45, allergens: ['leite', 'lactose', 'gluten'], tags: ['iogurte', 'doce'], portions: [{ label: '1 pote (110 g)', weight_g: 110 }] }),
  L('Iogurte Parmalat Fit', 'Parmalat', 'dairy', 64, 8.3, 5, 1.2, 100, '1 pote (100 g)', { sodium_mg_100g: 50, allergens: ['leite', 'lactose'], tags: ['iogurte'], portions: [{ label: '1 pote (100 g)', weight_g: 100 }] }),
  L('Iogurte Itambé Whey Chocolate', 'Itambé', 'dairy', 58, 6, 5.6, 1, 120, '1 pote (120 g)', { sodium_mg_100g: 55, allergens: ['leite', 'lactose', 'soja'], tags: ['iogurte'], portions: [{ label: '1 pote (120 g)', weight_g: 120 }] }),
  // Congelados e pratos prontos
  L('Pizza Calabresa Sadia (congelada)', 'Sadia', 'ready_meals', 247, 12, 25, 11, 100, '1 fatia (100 g)', { sodium_mg_100g: 520, prep_state: 'prepared', tags: ['congelado', 'pizza', 'prato_pronto'], allergens: ['gluten', 'leite', 'lactose'], portions: [{ label: '1 fatia (100 g)', weight_g: 100 }, { label: '2 fatias (200 g)', weight_g: 200 }] }),
  L('Pizza 4 Queijos Sadia (congelada)', 'Sadia', 'ready_meals', 274, 11, 26, 14, 100, '1 fatia (100 g)', { sodium_mg_100g: 540, prep_state: 'prepared', tags: ['congelado', 'pizza', 'prato_pronto'], allergens: ['gluten', 'leite', 'lactose'], portions: [{ label: '1 fatia (100 g)', weight_g: 100 }, { label: '2 fatias (200 g)', weight_g: 200 }] }),
  L('Pão de queijo Forno de Minas (congelado)', 'Forno de Minas', 'ready_meals', 300, 8.2, 33, 15, 25, '1 unidade (25 g)', { sodium_mg_100g: 360, prep_state: 'baked', tags: ['congelado', 'lanche'], allergens: ['leite', 'lactose'], portions: [{ label: '1 unidade (25 g)', weight_g: 25 }, { label: '4 unidades (100 g)', weight_g: 100 }] }),
  L('Pão de queijo recheado Catupiry', 'Catupiry', 'ready_meals', 312, 6.5, 35, 16, 30, '1 unidade (30 g)', { sodium_mg_100g: 420, prep_state: 'baked', tags: ['congelado', 'lanche'], allergens: ['leite', 'lactose'], portions: [{ label: '1 unidade (30 g)', weight_g: 30 }] }),
  L('Goma de tapioca Da Terrinha', 'Da Terrinha', 'processed', 242, 0, 60, 0, 30, '2 colheres de sopa (30 g)', { sodium_mg_100g: 5, prep_state: 'dry', tags: ['tapioca', 'gluten_free'], portions: [{ label: '2 colheres de sopa (30 g)', weight_g: 30 }] }),
  // Molhos e suplementos
  L('Maionese Hellmann\'s Light', 'Hellmann\'s', 'processed', 175, 0, 9.2, 15, 12, '1 colher de sopa (12 g)', { sodium_mg_100g: 1100, tags: ['molho'], allergens: ['ovo'], portions: [{ label: '1 colher de sopa (12 g)', weight_g: 12 }] }),
  L('Ketchup Hellmann\'s Tradicional', 'Hellmann\'s', 'processed', 108, 0.8, 24.2, 0, 12, '1 colher de sopa (12 g)', { sugars_100g: 21, sodium_mg_100g: 1100, tags: ['molho'], portions: [{ label: '1 colher de sopa (12 g)', weight_g: 12 }] }),
  L('Top Whey 3W Max Titanium (pó)', 'Max Titanium', 'supplements', 425, 80, 10.8, 6.8, 30, '1 dose (30 g)', { sodium_mg_100g: 160, prep_state: 'dry', tags: ['suplemento', 'whey'], allergens: ['leite', 'lactose', 'soja'], portions: [{ label: '1 dose (30 g)', weight_g: 30 }] }),
  L('My Whey Integralmédica (pó)', 'Integralmédica', 'supplements', 380, 52.5, 30, 5, 30, '1 dose (30 g)', { sodium_mg_100g: 150, prep_state: 'dry', tags: ['suplemento', 'whey'], allergens: ['leite', 'lactose', 'soja'], portions: [{ label: '1 dose (30 g)', weight_g: 30 }] }),
  L('Barra de proteína Nutrata Havanna Dulce de Leche', 'Nutrata', 'supplements', 420, 27.5, 40, 16.3, 40, '1 barra (40 g)', { sodium_mg_100g: 220, prep_state: 'processed', tags: ['suplemento', 'barra'], allergens: ['leite', 'lactose', 'soja'], portions: [{ label: '1 barra (40 g)', weight_g: 40 }] }),
  L('Barra de proteína Best Whey Cookies & Cream', 'Best Whey', 'supplements', 392, 26.5, 38.8, 20.2, 40, '1 barra (40 g)', { sodium_mg_100g: 230, prep_state: 'processed', tags: ['suplemento', 'barra'], allergens: ['leite', 'lactose', 'soja', 'gluten'], portions: [{ label: '1 barra (40 g)', weight_g: 40 }] }),

  // ===== Pães e derivados: outras marcas e versões =====
  L('Pão Pullman Integral 100%', 'Pullman', 'processed', 234, 12.5, 40, 2.8, 25, '1 fatia (25 g)', { fiber_100g: 7.5, sodium_mg_100g: 400, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão Pullman Sem Casca', 'Pullman', 'processed', 270, 8.5, 52, 3, 25, '1 fatia (25 g)', { sodium_mg_100g: 470, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão Pullman Artesano Integral', 'Pullman', 'processed', 240, 9.5, 44, 2.8, 25, '1 fatia (25 g)', { fiber_100g: 6, sodium_mg_100g: 420, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de hambúrguer Pullman com gergelim', 'Pullman', 'processed', 288, 10.5, 50, 4.5, 50, '1 unidade (50 g)', { sodium_mg_100g: 430, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten', 'gergelim'], portions: [{ label: '1 unidade (50 g)', weight_g: 50 }] }),
  L('Pão de forma integral Nutrella 100% Integral', 'Nutrella', 'processed', 248, 12, 40, 3.2, 25, '1 fatia (25 g)', { fiber_100g: 7, sodium_mg_100g: 400, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de forma branco Nutrella', 'Nutrella', 'processed', 265, 8.3, 50, 3, 25, '1 fatia (25 g)', { sodium_mg_100g: 460, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de forma branco Seven Boys', 'Seven Boys', 'processed', 272, 8.2, 52, 3, 25, '1 fatia (25 g)', { sodium_mg_100g: 470, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão Seven Boys Artesanal Integral', 'Seven Boys', 'processed', 235, 10, 42, 3, 25, '1 fatia (25 g)', { fiber_100g: 6, sodium_mg_100g: 420, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de forma integral Bauducco', 'Bauducco', 'processed', 250, 11, 42, 3.2, 25, '1 fatia (25 g)', { fiber_100g: 6.5, sodium_mg_100g: 410, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de forma branco Bauducco', 'Bauducco', 'processed', 268, 8.5, 51, 3, 25, '1 fatia (25 g)', { sodium_mg_100g: 460, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de forma integral Wickbold Sem Casca', 'Wickbold', 'processed', 245, 11, 42, 3, 25, '1 fatia (25 g)', { fiber_100g: 6, sodium_mg_100g: 400, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 fatia (25 g)', weight_g: 25 }, { label: '2 fatias (50 g)', weight_g: 50 }] }),
  L('Pão de batata (padaria)', 'Padaria', 'ready_meals', 280, 7, 45, 7, 60, '1 unidade (60 g)', { sodium_mg_100g: 400, prep_state: 'baked', tags: ['pao', 'padaria', 'lanche'], allergens: ['gluten', 'leite', 'ovo'], portions: [{ label: '1 unidade (60 g)', weight_g: 60 }] }),
  L('Pão de hot dog', 'Padaria', 'processed', 290, 8.5, 52, 5, 45, '1 unidade (45 g)', { sodium_mg_100g: 450, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 unidade (45 g)', weight_g: 45 }] }),
  L('Pão sírio (pão árabe)', 'Padaria', 'processed', 275, 9, 55, 2, 60, '1 unidade (60 g)', { sodium_mg_100g: 420, prep_state: 'baked', tags: ['pao', 'padaria'], allergens: ['gluten'], portions: [{ label: '1 unidade (60 g)', weight_g: 60 }] }),

  // ===== Ovos e derivados =====
  L('Ovo de galinha mexido', 'Caseiro', 'eggs', 166, 10.5, 1.6, 12.5, 100, '2 ovos mexidos (100 g)', { sodium_mg_100g: 150, prep_state: 'cooked', tags: ['ovo', 'cafe_da_manha', 'lanche'], allergens: ['ovo'], reference_label: 'TACO 4ª ed. (NEPA/UNICAMP)', portions: [{ label: '1 ovo (50 g)', weight_g: 50 }, { label: '2 ovos (100 g)', weight_g: 100 }], natural: true }),
  L('Ovo de codorna cozido', 'Caseiro', 'eggs', 158, 13, 0.4, 11, 10, '1 unidade (10 g)', { sodium_mg_100g: 130, prep_state: 'cooked', tags: ['ovo', 'lanche'], allergens: ['ovo'], portions: [{ label: '1 unidade (10 g)', weight_g: 10 }, { label: '5 unidades (50 g)', weight_g: 50 }], natural: true }),
  L('Clara de ovo cozida', 'Caseiro', 'eggs', 52, 10.9, 0.7, 0.2, 33, '1 clara (33 g)', { sodium_mg_100g: 160, prep_state: 'cooked', tags: ['ovo', 'cafe_da_manha'], allergens: ['ovo'], portions: [{ label: '1 clara (33 g)', weight_g: 33 }, { label: '3 claras (100 g)', weight_g: 100 }], natural: true }),
  L('Gema de ovo cozida', 'Caseiro', 'eggs', 322, 15.9, 3.6, 26.5, 17, '1 gema (17 g)', { sodium_mg_100g: 50, prep_state: 'cooked', tags: ['ovo'], allergens: ['ovo'], portions: [{ label: '1 gema (17 g)', weight_g: 17 }, { label: '3 gemas (51 g)', weight_g: 51 }], natural: true }),
  L('Ovo pochê', 'Caseiro', 'eggs', 143, 12.6, 0.7, 9.5, 50, '1 unidade (50 g)', { sodium_mg_100g: 150, prep_state: 'cooked', tags: ['ovo', 'cafe_da_manha'], allergens: ['ovo'], portions: [{ label: '1 unidade (50 g)', weight_g: 50 }, { label: '2 unidades (100 g)', weight_g: 100 }], natural: true }),
  L('Ovo caipira cozido', 'Caseiro', 'eggs', 150, 12.8, 0.8, 10.2, 50, '1 unidade (50 g)', { sodium_mg_100g: 140, prep_state: 'cooked', tags: ['ovo', 'cafe_da_manha'], allergens: ['ovo'], portions: [{ label: '1 unidade (50 g)', weight_g: 50 }, { label: '2 unidades (100 g)', weight_g: 100 }], natural: true }),
  L('Omelete simples (2 ovos)', 'Caseiro', 'eggs', 168, 11, 1.2, 13, 120, '1 omelete (120 g)', { sodium_mg_100g: 180, prep_state: 'cooked', tags: ['ovo', 'cafe_da_manha', 'lanche'], allergens: ['ovo'], portions: [{ label: '1 omelete (120 g)', weight_g: 120 }], natural: true }),
  L('Omelete de queijo', 'Caseiro', 'eggs', 215, 14, 2, 16.5, 130, '1 omelete (130 g)', { sodium_mg_100g: 320, prep_state: 'cooked', tags: ['ovo', 'cafe_da_manha', 'lanche'], allergens: ['ovo', 'leite', 'lactose'], portions: [{ label: '1 omelete (130 g)', weight_g: 130 }], natural: true }),

  // ===== Salgados de padaria e lanchonete =====
  L('Coxinha de frango com Catupiry', 'Salgados', 'ready_meals', 270, 9.5, 24, 15, 90, '1 unidade (90 g)', { sodium_mg_100g: 480, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten', 'leite', 'ovo'], portions: [{ label: '1 unidade (90 g)', weight_g: 90 }] }),
  L('Pastel de queijo', 'Salgados', 'ready_meals', 310, 9, 30, 17.5, 100, '1 unidade (100 g)', { sodium_mg_100g: 520, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (100 g)', weight_g: 100 }] }),
  L('Pastel de frango', 'Salgados', 'ready_meals', 290, 10, 28, 15.5, 100, '1 unidade (100 g)', { sodium_mg_100g: 510, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten'], portions: [{ label: '1 unidade (100 g)', weight_g: 100 }] }),
  L('Pastel de pizza', 'Salgados', 'ready_meals', 300, 9, 30, 16, 100, '1 unidade (100 g)', { sodium_mg_100g: 560, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (100 g)', weight_g: 100 }] }),
  L('Kibe assado', 'Salgados', 'ready_meals', 230, 11, 22, 11, 80, '1 unidade (80 g)', { sodium_mg_100g: 480, prep_state: 'baked', tags: ['salgado', 'lanche'], allergens: ['gluten'], portions: [{ label: '1 unidade (80 g)', weight_g: 80 }] }),
  L('Kibe frito', 'Salgados', 'ready_meals', 280, 11, 24, 16, 80, '1 unidade (80 g)', { sodium_mg_100g: 500, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten'], portions: [{ label: '1 unidade (80 g)', weight_g: 80 }] }),
  L('Esfiha de carne', 'Salgados', 'ready_meals', 250, 10, 28, 10, 90, '1 unidade (90 g)', { sodium_mg_100g: 460, prep_state: 'baked', tags: ['salgado', 'lanche', 'fast_food'], allergens: ['gluten'], portions: [{ label: '1 unidade (90 g)', weight_g: 90 }] }),
  L('Esfiha de queijo', 'Salgados', 'ready_meals', 260, 9, 30, 11, 90, '1 unidade (90 g)', { sodium_mg_100g: 480, prep_state: 'baked', tags: ['salgado', 'lanche', 'fast_food'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (90 g)', weight_g: 90 }] }),
  L('Empada de frango', 'Salgados', 'ready_meals', 300, 9, 30, 16, 80, '1 unidade (80 g)', { sodium_mg_100g: 480, prep_state: 'baked', tags: ['salgado', 'lanche'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (80 g)', weight_g: 80 }] }),
  L('Enroladinho de salsicha', 'Salgados', 'ready_meals', 290, 9, 28, 15.5, 60, '1 unidade (60 g)', { sodium_mg_100g: 540, prep_state: 'baked', tags: ['salgado', 'lanche'], allergens: ['gluten', 'leite', 'ovo'], portions: [{ label: '1 unidade (60 g)', weight_g: 60 }] }),
  L('Rissole de queijo', 'Salgados', 'ready_meals', 280, 8, 30, 14, 60, '1 unidade (60 g)', { sodium_mg_100g: 500, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (60 g)', weight_g: 60 }] }),
  L('Croissant simples', 'Padaria', 'ready_meals', 406, 8.2, 45.8, 21, 60, '1 unidade (60 g)', { sodium_mg_100g: 420, prep_state: 'baked', tags: ['lanche', 'padaria'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (60 g)', weight_g: 60 }] }),
  L('Croissant de presunto e queijo', 'Padaria', 'ready_meals', 330, 11, 30, 18, 90, '1 unidade (90 g)', { sodium_mg_100g: 560, prep_state: 'baked', tags: ['lanche', 'padaria', 'salgado'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (90 g)', weight_g: 90 }] }),
  L('Bolinha de queijo', 'Salgados', 'ready_meals', 300, 8, 32, 15, 25, '1 unidade (25 g)', { sodium_mg_100g: 480, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (25 g)', weight_g: 25 }, { label: '4 unidades (100 g)', weight_g: 100 }] }),
  L('Bolinho de bacalhau', 'Salgados', 'ready_meals', 280, 12, 18, 17, 30, '1 unidade (30 g)', { sodium_mg_100g: 520, prep_state: 'fried', tags: ['salgado', 'lanche'], allergens: ['gluten', 'ovo', 'peixe'], portions: [{ label: '1 unidade (30 g)', weight_g: 30 }, { label: '3 unidades (90 g)', weight_g: 90 }] }),
  L('Cachorro-quente completo', 'Lanchonete', 'ready_meals', 290, 11, 26, 15, 180, '1 unidade (180 g)', { sodium_mg_100g: 620, prep_state: 'prepared', tags: ['fast_food', 'lanche'], allergens: ['gluten', 'leite', 'ovo'], portions: [{ label: '1 unidade (180 g)', weight_g: 180 }] }),
  L('Sanduíche natural de frango', 'Lanchonete', 'ready_meals', 190, 13, 20, 6, 150, '1 unidade (150 g)', { sodium_mg_100g: 480, prep_state: 'prepared', tags: ['lanche'], allergens: ['gluten', 'ovo', 'leite'], portions: [{ label: '1 unidade (150 g)', weight_g: 150 }] }),

  // ===== Fast food: outras redes =====
  L('McChicken (McDonald\'s)', 'McDonald\'s', 'ready_meals', 250, 11, 25, 11.5, 165, '1 sanduíche (165 g)', { sodium_mg_100g: 480, prep_state: 'prepared', tags: FAST, allergens: ['gluten', 'ovo'], portions: [{ label: '1 sanduíche (165 g)', weight_g: 165 }] }),
  L('Quarteirão (McDonald\'s)', 'McDonald\'s', 'ready_meals', 255, 15, 18, 14, 200, '1 sanduíche (200 g)', { sodium_mg_100g: 520, prep_state: 'prepared', tags: FAST, allergens: ['gluten', 'leite'], portions: [{ label: '1 sanduíche (200 g)', weight_g: 200 }] }),
  L('McFish (McDonald\'s)', 'McDonald\'s', 'ready_meals', 260, 11, 24, 13, 140, '1 sanduíche (140 g)', { sodium_mg_100g: 500, prep_state: 'prepared', tags: FAST, allergens: ['gluten', 'peixe', 'ovo'], portions: [{ label: '1 sanduíche (140 g)', weight_g: 140 }] }),
  L('Casquinha de sorvete (McDonald\'s)', 'McDonald\'s', 'processed', 180, 4, 30, 5, 90, '1 unidade (90 g)', { sugars_100g: 24, sodium_mg_100g: 70, prep_state: 'prepared', tags: ['sorvete', 'doce'], allergens: ['leite', 'lactose', 'gluten'], portions: [{ label: '1 unidade (90 g)', weight_g: 90 }] }),
  L('Whopper Duplo (Burger King)', 'Burger King', 'ready_meals', 275, 14, 15, 17, 350, '1 sanduíche (350 g)', { sodium_mg_100g: 430, prep_state: 'prepared', tags: FAST, allergens: ['gluten', 'leite', 'gergelim'], portions: [{ label: '1 sanduíche (350 g)', weight_g: 350 }] }),
  L('Chicken Crispy (Burger King)', 'Burger King', 'ready_meals', 240, 11, 20, 13, 180, '1 sanduíche (180 g)', { sodium_mg_100g: 480, prep_state: 'prepared', tags: FAST, allergens: ['gluten'], portions: [{ label: '1 sanduíche (180 g)', weight_g: 180 }] }),
  L('Esfiha de carne (Habib\'s)', 'Habib\'s', 'ready_meals', 240, 9, 28, 10, 90, '1 unidade (90 g)', { sodium_mg_100g: 460, prep_state: 'baked', tags: FAST, allergens: ['gluten'], portions: [{ label: '1 unidade (90 g)', weight_g: 90 }] }),
  L('Esfiha de queijo (Habib\'s)', 'Habib\'s', 'ready_meals', 250, 8, 30, 11, 90, '1 unidade (90 g)', { sodium_mg_100g: 480, prep_state: 'baked', tags: FAST, allergens: ['gluten', 'leite'], portions: [{ label: '1 unidade (90 g)', weight_g: 90 }] }),
  L('Sanduíche Subway Frango Teriyaki (15 cm)', 'Subway', 'ready_meals', 190, 11, 24, 5, 220, '1 sanduíche (220 g)', { sodium_mg_100g: 450, prep_state: 'prepared', tags: FAST, allergens: ['gluten', 'soja'], portions: [{ label: '1 sanduíche 15 cm (220 g)', weight_g: 220 }] }),
  L('Frango frito KFC (tulipa)', 'KFC', 'ready_meals', 290, 19, 10, 19, 100, '1 pedaço (100 g)', { sodium_mg_100g: 620, prep_state: 'fried', tags: FAST, allergens: ['gluten', 'leite'], portions: [{ label: '1 pedaço (100 g)', weight_g: 100 }, { label: '2 pedaços (200 g)', weight_g: 200 }] }),
  L('Milk shake Ovomaltine (Bob\'s) 300 ml', 'Bob\'s', 'beverages', 130, 3.2, 20, 4, 300, '1 copo (300 ml)', { sugars_100g: 17, sodium_mg_100g: 60, prep_state: 'prepared', tags: ['bebida', 'doce'], allergens: ['leite', 'lactose'], portions: [{ label: '1 copo (300 ml)', weight_g: 300 }] }),

  // ===== Salgadinhos e petiscos: mais sabores e marcas =====
  L('Salgadinho Doritos Sweet Chili', 'Doritos', 'processed', 498, 6.2, 58, 26.5, 45, '1 porção (45 g)', { sodium_mg_100g: 640, tags: SNACK, allergens: ['milho'], portions: [{ label: '1 porção (45 g)', weight_g: 45 }, { label: '1 pacote (140 g)', weight_g: 140 }] }),
  L('Salgadinho Cheetos Puffs', 'Cheetos', 'processed', 560, 6, 54, 35, 40, '1 porção (40 g)', { sodium_mg_100g: 760, tags: SNACK, allergens: ['leite'], portions: [{ label: '1 porção (40 g)', weight_g: 40 }] }),
  L('Salgadinho Fandangos Queijo', 'Fandangos', 'processed', 470, 6, 60, 23, 40, '1 porção (40 g)', { sodium_mg_100g: 720, tags: SNACK, allergens: ['milho', 'leite'], portions: [{ label: '1 porção (40 g)', weight_g: 40 }] }),
  L('Salgadinho Torcida Onion Rings', 'Torcida', 'processed', 480, 6, 56, 26, 40, '1 porção (40 g)', { sodium_mg_100g: 700, tags: SNACK, allergens: ['trigo'], portions: [{ label: '1 porção (40 g)', weight_g: 40 }] }),
  L('Salgadinho Sensações Elma Chips', 'Elma Chips', 'processed', 520, 6, 52, 32, 40, '1 porção (40 g)', { sodium_mg_100g: 680, tags: SNACK, allergens: ['leite'], portions: [{ label: '1 porção (40 g)', weight_g: 40 }] }),
  L('Batata Pringles Cebola', 'Pringles', 'processed', 530, 5, 52, 33, 40, '1 porção (40 g)', { sodium_mg_100g: 600, tags: SNACK, portions: [{ label: '1 porção (40 g)', weight_g: 40 }] }),
  L('Batata Lay\'s Rustic Páprica', 'Lay\'s', 'processed', 540, 6, 52, 34, 40, '1 porção (40 g)', { sodium_mg_100g: 620, tags: SNACK, portions: [{ label: '1 porção (40 g)', weight_g: 40 }] }),
  L('Amendoim japonês', 'Dori', 'processed', 500, 22, 42, 27, 30, '1 punhado (30 g)', { sodium_mg_100g: 320, tags: ['salgadinho', 'snack', 'oleaginosa'], allergens: ['amendoim', 'trigo', 'soja'], portions: [{ label: '1 punhado (30 g)', weight_g: 30 }, { label: '1 pacote (80 g)', weight_g: 80 }] }),
  L('Pipoca de micro-ondas (Yoki)', 'Yoki', 'processed', 480, 7, 55, 25, 100, '1 pacote (100 g)', { sodium_mg_100g: 520, fiber_100g: 8, prep_state: 'prepared', tags: ['salgadinho', 'snack', 'lanche'], allergens: ['milho'], portions: [{ label: '1 pacote (100 g)', weight_g: 100 }] }),

  // ===== Laticínios e outras marcas =====
  L('Leite integral Parmalat', 'Parmalat', 'dairy', 60, 3.2, 4.7, 3.3, 200, '1 copo (200 ml)', { sugars_100g: 4.7, sodium_mg_100g: 50, tags: ['leite', 'laticinio', 'bebida'], allergens: ['leite', 'lactose'], portions: [{ label: '1 copo (200 ml)', weight_g: 200 }, { label: '1 caixa (1 L)', weight_g: 1000 }] }),
  L('Leite integral Itambé', 'Itambé', 'dairy', 61, 3.2, 4.8, 3.4, 200, '1 copo (200 ml)', { sugars_100g: 4.8, sodium_mg_100g: 50, tags: ['leite', 'laticinio', 'bebida'], allergens: ['leite', 'lactose'], portions: [{ label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Leite desnatado Piracanjuba', 'Piracanjuba', 'dairy', 35, 3.3, 4.8, 0.2, 200, '1 copo (200 ml)', { sugars_100g: 4.8, sodium_mg_100g: 50, tags: ['leite', 'laticinio', 'bebida'], allergens: ['leite', 'lactose'], portions: [{ label: '1 copo (200 ml)', weight_g: 200 }] }),
  L('Requeijão cremoso Poços de Caldas', 'Poços de Caldas', 'dairy', 258, 10, 3, 23.5, 30, '1 colher de sopa (30 g)', { sodium_mg_100g: 480, tags: ['queijo', 'laticinio', 'molho'], allergens: ['leite', 'lactose'], portions: [{ label: '1 colher de sopa (30 g)', weight_g: 30 }] }),
  L('Queijo prato fatiado Polenghi', 'Polenghi', 'dairy', 330, 22, 1.5, 26, 20, '1 fatia (20 g)', { sodium_mg_100g: 560, tags: ['queijo', 'laticinio'], allergens: ['leite', 'lactose'], portions: [{ label: '1 fatia (20 g)', weight_g: 20 }] }),
  L('Queijo mussarela fatiado Scala', 'Scala', 'dairy', 300, 22, 3, 22.5, 20, '1 fatia (20 g)', { sodium_mg_100g: 520, tags: ['queijo', 'laticinio'], allergens: ['leite', 'lactose'], portions: [{ label: '1 fatia (20 g)', weight_g: 20 }] }),
  L('Manteiga com sal Itambé', 'Itambé', 'dairy', 730, 0.5, 0.6, 81, 10, '1 colher de chá (10 g)', { sodium_mg_100g: 580, tags: ['manteiga', 'laticinio'], allergens: ['leite', 'lactose'], portions: [{ label: '1 colher de chá (10 g)', weight_g: 10 }, { label: '1 ponta de faca (5 g)', weight_g: 5 }] }),
  L('Peito de peru defumado Sadia', 'Sadia', 'processed', 95, 18, 1.5, 2, 30, '3 fatias (30 g)', { sodium_mg_100g: 780, tags: ['embutido', 'frios'], allergens: ['soja'], portions: [{ label: '3 fatias (30 g)', weight_g: 30 }] }),
  L('Iogurte natural desnatado Itambé', 'Itambé', 'dairy', 42, 4.2, 5.8, 0.2, 170, '1 pote (170 g)', { sugars_100g: 5.8, sodium_mg_100g: 50, tags: ['iogurte', 'laticinio'], allergens: ['leite', 'lactose'], portions: [{ label: '1 pote (170 g)', weight_g: 170 }] }),
  L('Iogurte grego natural Danone', 'Danone', 'dairy', 110, 5, 12, 4.5, 100, '1 pote (100 g)', { sugars_100g: 11, sodium_mg_100g: 45, tags: ['iogurte', 'laticinio'], allergens: ['leite', 'lactose'], portions: [{ label: '1 pote (100 g)', weight_g: 100 }] }),
  L('Iogurte YoPRO Natural (Danone)', 'Danone', 'dairy', 58, 10, 4, 0.7, 250, '1 pote (250 g)', { sugars_100g: 3.5, sodium_mg_100g: 55, tags: ['iogurte', 'laticinio', 'proteico'], allergens: ['leite', 'lactose'], portions: [{ label: '1 pote (250 g)', weight_g: 250 }] }),
  L('Barra de cereal Nutry Banana', 'Nutry', 'processed', 390, 5, 78, 7, 25, '1 unidade (25 g)', { sugars_100g: 30, fiber_100g: 4, sodium_mg_100g: 180, prep_state: 'processed', tags: ['doce', 'lanche', 'cereal'], allergens: ['gluten', 'aveia', 'leite'], portions: [{ label: '1 unidade (25 g)', weight_g: 25 }] }),
  L('Whey concentrado Growth Supplements (pó)', 'Growth Supplements', 'supplements', 415, 77, 9, 8, 30, '1 dose (30 g)', { sodium_mg_100g: 180, prep_state: 'dry', tags: ['suplemento', 'whey'], allergens: ['leite', 'lactose', 'soja'], portions: [{ label: '1 dose (30 g)', weight_g: 30 }] }),

]
