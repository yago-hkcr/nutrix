import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, rateLimit, readJsonBody } from '@/lib/server/http'
import { callAi, getAiStatus, getPublicAiStatus, toFriendlyAiError } from '@/lib/integrations/ai'
import { buildVisionSystemPrompt, buildVisionUserPrompt, isStrongExternalMatch, matchComponentToFoods, sanitizeVisionResponse } from '@/lib/nutrition/scanner-utils'
import { getAllVisibleFoods, findFoodById, getPortionsForFood } from '@/lib/db/food-repo'
import { searchOffFoods } from '@/lib/integrations/openfoodfacts'
import { scaleNutrients, sumNutrients } from '@/lib/nutrition/engine'
import { scoreFoodMatch } from '@/lib/nutrition/food-search'
import { parseDataUrl, validateImageBuffer } from '@/lib/server/image-utils'
import { MEAL_TYPES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'
export const maxDuration = 120

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response

    const rl = rateLimit(`scan:user:${auth.user.id}`, 10, 10 * 60 * 1000)
    if (!rl.ok) {
      return jsonError(`Limite de análises por IA atingido (proteção de cota gratuita). Aguarde ${rl.retryAfterSec} segundos.`, 429, 'SCAN_RATE_LIMITED')
    }

    const aiStatus = getAiStatus()
    if (!aiStatus.configured) {
      return jsonError('Os recursos de IA ainda não estão ativos neste servidor.', 503, 'AI_NOT_CONFIGURED', { aiStatus: getPublicAiStatus() })
    }

    const body = await readJsonBody(req, 26 * 1024 * 1024)
    const rawImages = Array.isArray(body.images) ? body.images : []
    if (rawImages.length === 0) return jsonError('Envie ao menos uma foto da refeição (ou use busca manual / código de barras).', 400)
    if (rawImages.length > 4) return jsonError('Máximo de 4 fotos por análise.', 400)

    const images: { mimeType: string; base64: string }[] = []
    for (let i = 0; i < rawImages.length; i++) {
      let parsed
      try {
        parsed = parseDataUrl(String(rawImages[i]))
      } catch (e: any) {
        return jsonError(`Imagem ${i + 1}: ${e.message}`, 400)
      }
      const check = validateImageBuffer(parsed.buffer, parsed.mimeType, 4 * 1024 * 1024)
      if (!check.ok) return jsonError(`Imagem ${i + 1}: ${check.error}`, 400, 'INVALID_IMAGE')
      images.push({ mimeType: parsed.mimeType, base64: parsed.base64 })
    }

    const mealLabel = MEAL_TYPES.find((m) => m.value === body.mealType)?.label || undefined

    const aiResult = await callAi({
      systemPrompt: buildVisionSystemPrompt(),
      messages: [{ role: 'user', content: buildVisionUserPrompt(body.notes, mealLabel) }],
      images,
      jsonMode: true,
      temperature: 0.2,
      userId: auth.user.id,
      feature: 'scanner_vision',
    })

    let parsed
    try {
      parsed = sanitizeVisionResponse(aiResult.text)
    } catch (parseErr: any) {
      return jsonError(parseErr.message || 'Não foi possível interpretar a resposta da IA.', 502, 'AI_PARSE_FAILED', { rawPreview: aiResult.text.slice(0, 300) })
    }

    let catalog = await getAllVisibleFoods(auth.user.id)
    let matched = parsed.components.map((comp) => matchComponentToFoods(comp, catalog))

    // Enriquecimento real via Open Food Facts (gratuito) para itens não encontrados na base local (até 3)
    if (body.enrichLive !== false) {
      const unmatchedIdx = matched.map((m, idx) => (m.requiresManualSelection ? idx : -1)).filter((x) => x >= 0).slice(0, 3)
      for (const idx of unmatchedIdx) {
        const comp = matched[idx]
        const query = comp.internationalName || comp.name
        try {
          const off = await searchOffFoods(query, { pageSize: 5 })
          const good = off.items
            .map((f) => ({ food: f, score: scoreFoodMatch(query, f) }))
            .filter((x) => isStrongExternalMatch(query, x.food))
            .sort((a, b) => b.score - a.score)[0]
          if (good) {
            catalog = [...catalog.filter((c) => c.id !== good.food.id), good.food]
            matched[idx] = matchComponentToFoods(comp, [good.food, ...catalog], { excludeIds: undefined })
            if (!matched[idx].matchedFood || matched[idx].matchedFood.id !== good.food.id) {
              matched[idx] = {
                ...matched[idx],
                foodId: good.food.id,
                matchedFood: good.food,
                candidates: [{ food: good.food, score: 55 }, ...matched[idx].candidates.slice(0, 2)],
                nutrition: scaleNutrients(good.food, comp.estimatedGrams),
                sourceLabel: 'Open Food Facts',
                requiresManualSelection: false,
              }
            }
          }
        } catch {
          // Falha na fonte externa não derruba a análise: o usuário pode buscar manualmente
        }
      }
      catalog = await getAllVisibleFoods(auth.user.id)
      // Remonta lista de candidatos completos do catálogo atual para troca manual rápida
      matched = matched.map((m, idx) => {
        const fresh = matchComponentToFoods(parsed.components[idx], catalog)
        return {
          ...fresh,
          // Preserva o match externo enriquecido se existia e o local não achou melhor
          ...(m.requiresManualSelection ? {} : m.matchedFood && m.matchedFood.id !== fresh.foodId && !fresh.matchedFood ? m : {}),
        }
      })
    }

    // Totais calculados exclusivamente pelo motor matemático sobre valores do banco
    const matchedNuts = matched.filter((m) => m.nutrition !== null).map((m) => m.nutrition!)
    const totals = sumNutrients(matchedNuts)

    const lowConfidenceCount = matched.filter((m) => m.confidence < 0.5).length
    const unmatchedCount = matched.filter((m) => m.requiresManualSelection).length
    if (lowConfidenceCount > 0) {
      parsed.warnings.push(`${lowConfidenceCount} alimento(s) têm confiança visual abaixo de 50%. Verifique se a identificação está correta antes de confirmar.`)
    }
    if (unmatchedCount > 0) {
      parsed.warnings.push(`${unmatchedCount} item(ns) não foram associados com segurança à base nutricional. Use o botão "Trocar / buscar" para selecionar o alimento correto — nenhum nutriente é inventado.`)
    }

    // Porções caseiras (colher, fatia, unidade...) de cada alimento identificado, para ajustar o peso por g ou por porção
    const portionsByComponent = await Promise.all(
      matched.map((m) => (m.foodId ? getPortionsForFood(m.foodId).catch(() => []) : Promise.resolve([]))),
    )

    return jsonOk({
      dishSummary: parsed.dishSummary,
      components: matched.map((m, compIdx) => ({
        name: m.name,
        internationalName: m.internationalName,
        estimatedGrams: m.estimatedGrams,
        confidence: m.confidence,
        prepState: m.prepState,
        notes: m.notes,
        foodId: m.foodId,
        matchedFood: m.matchedFood,
        candidates: m.candidates.map((c) => c.food),
        nutrition: m.nutrition,
        sourceLabel: m.sourceLabel,
        requiresManualSelection: m.requiresManualSelection,
        portions: portionsByComponent[compIdx] || [],
      })),
      warnings: Array.from(new Set(parsed.warnings)),
      overallNotes: parsed.overallNotes,
      totals,
      disclaimer:
        'Esta análise é uma ESTIMATIVA por visão computacional. Peso, óleos, molhos e ingredientes ocultos podem alterar significativamente os valores. Ajuste as quantidades e confirme antes de salvar.',
    })
  } catch (err) {
    const friendly = toFriendlyAiError(err)
    return jsonError(friendly.message, friendly.status, friendly.code, friendly.statusInfo ? { aiStatus: getPublicAiStatus() } : undefined)
  }
}

void findFoodById
void handleRouteError
