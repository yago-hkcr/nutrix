import { describe, expect, it } from 'vitest'
import { buildPortionOptions, parsePortionLabel, pluralizeUnit } from '../src/lib/nutrition/portions'

describe('porções caseiras — interpretação de rótulos', () => {
  it('"1 colher de sopa cheia" (25 g) → colher de sopa, 25 g por unidade', () => {
    const p = parsePortionLabel('1 colher de sopa cheia', 25)
    expect(p).not.toBeNull()
    expect(p!.qty).toBe(1)
    expect(p!.unitLabel).toBe('Colher de sopa')
    expect(p!.gramsPerUnit).toBe(25)
  })

  it('"4 colheres de sopa (porção comum)" (100 g) → singulariza e divide por unidade', () => {
    const p = parsePortionLabel('4 colheres de sopa (porção comum)', 100)
    expect(p).not.toBeNull()
    expect(p!.qty).toBe(4)
    expect(p!.unitLabel).toBe('Colher de sopa')
    expect(p!.gramsPerUnit).toBe(25)
  })

  it('"3 biscoitos (30 g)" → 10 g por biscoito; "1 fatia (25 g)" → fatia de 25 g', () => {
    expect(parsePortionLabel('3 biscoitos (30 g)', 30)).toMatchObject({ unitLabel: 'Biscoito', gramsPerUnit: 10 })
    expect(parsePortionLabel('1 fatia (25 g)', 25)).toMatchObject({ unitLabel: 'Fatia', gramsPerUnit: 25 })
    expect(parsePortionLabel('2 colheres de sopa (20 g)', 20)).toMatchObject({ unitLabel: 'Colher de sopa', gramsPerUnit: 10 })
    expect(parsePortionLabel('1 xícara de chá (240 ml)', 240)).toMatchObject({ unitLabel: 'Xícara de chá', gramsPerUnit: 240 })
  })

  it('ignora rótulos que não são medidas contáveis', () => {
    expect(parsePortionLabel('100 g', 100)).toBeNull()
    expect(parsePortionLabel('1 porção / unidade padrão', 50)).toBeNull()
    expect(parsePortionLabel('', 50)).toBeNull()
  })
})

describe('porções caseiras — montagem das opções', () => {
  it('usa as porções do banco, une duplicatas da mesma unidade e mantém a gramagem por unidade', () => {
    const opts = buildPortionOptions(
      [
        { label: '1 colher de sopa cheia', weight_g: 25 },
        { label: '4 colheres de sopa (porção comum)', weight_g: 100 },
        { label: '1 escumadeira média', weight_g: 50 },
      ],
      { name: 'Arroz branco cozido', category: 'grains' },
    )
    // "colher de sopa cheia" e "4 colheres de sopa" viram a mesma unidade (25 g) e não duplicam
    expect(opts.map((o) => `${o.unitLabel}:${o.gramsPerUnit}`)).toEqual(['Colher de sopa:25', 'Escumadeira:50'])
    expect(opts.every((o) => o.source === 'db')).toBe(true)
  })

  it('sem porções no banco, deduz do rótulo de porção do alimento (ex.: pão de forma)', () => {
    const opts = buildPortionOptions([], { name: 'Pão de forma branco (Weggler)', serving_label: '1 fatia (25 g)', serving_size_g: 25, unit_weight_g: 25 })
    expect(opts[0]).toMatchObject({ unitLabel: 'Fatia', gramsPerUnit: 25, source: 'label' })
  })

  it('sem porções nem rótulo, sugere medidas típicas (azeite → colher de sopa 13 g)', () => {
    const opts = buildPortionOptions([], { name: 'Azeite de oliva extra virgem', category: 'oils_fats' })
    expect(opts[0]).toMatchObject({ unitLabel: 'Colher de sopa', gramsPerUnit: 13, source: 'inferred' })
    expect(opts.some((o) => o.unitLabel === 'Colher de chá' && o.gramsPerUnit === 4)).toBe(true)
  })

  it('pão de queijo é contado por unidade; alimento sem nada cai na porção padrão', () => {
    const paoQueijo = buildPortionOptions([], { name: 'Pão de queijo caseiro' })
    expect(paoQueijo[0]).toMatchObject({ unitLabel: 'Unidade', gramsPerUnit: 25 })
    const semNada = buildPortionOptions([], { name: 'Alimento genérico XYZ', serving_size_g: 80 })
    expect(semNada[0]).toMatchObject({ unitLabel: 'Porção', gramsPerUnit: 80, source: 'fallback' })
  })

  it('pluraliza unidades para exibição', () => {
    expect(pluralizeUnit('Colher de sopa')).toBe('Colheres de sopa')
    expect(pluralizeUnit('Unidade')).toBe('Unidades')
    expect(pluralizeUnit('Fatia')).toBe('Fatias')
    expect(pluralizeUnit('Dose')).toBe('Doses')
  })
})
