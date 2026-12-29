import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, rateLimit, readJsonBody } from '@/lib/server/http'
import { callAi, getAiStatus, getPublicAiStatus, toFriendlyAiError } from '@/lib/integrations/ai'
import { queryAll, runSql, todayStr, dateStrOffset } from '@/lib/db/client'
import { getProfile, getCurrentGoal, profileToPublic } from '@/lib/server/profile-service'
import { loadDiaryByDate } from '@/lib/server/diary-service'
import { OBJECTIVES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'
export const maxDuration = 90

async function buildRealUserContext(userId: number) {
  const profileRow = await getProfile(userId)
  const profile = profileToPublic(profileRow)
  const goal = await getCurrentGoal(userId)
  const today = todayStr()
  const diary = await loadDiaryByDate(userId, today)
  const water = await queryAll(`SELECT logged_at, amount_ml FROM hydration_logs WHERE owner_id = ? AND log_date = ? ORDER BY id DESC`, userId, today)

  const start7 = dateStrOffset(-6)
  const weekCalories = await queryAll(
    `SELECT d.entry_date as date, SUM(i.calories) as calories, SUM(i.protein_g) as protein
     FROM food_diary d JOIN food_diary_items i ON i.diary_id = d.id
     WHERE d.owner_id = ? AND d.entry_date >= ? GROUP BY d.entry_date`,
    userId,
    start7,
  ) as any[]
  const workouts = await queryAll(`SELECT session_date, modality, duration_min, intensity FROM training_sessions WHERE owner_id = ? AND session_date >= ?`, userId, start7)
  const activePlan = await queryAll(`SELECT id, name, scope, objective, target_calories FROM meal_plans WHERE owner_id = ? AND is_active = 1 ORDER BY id DESC LIMIT 1`, userId) as any[]

  const objectiveLabel = OBJECTIVES.find((o) => o.value === (goal?.objective || profile?.objective))?.label || profile?.objective || 'não definido'

  // Dados corporais: explicitamente marca campos ausentes como "não informado" (a IA nunca pode inventar)
  const fmtOrMissing = (v: unknown, unit = '') => (v === null || v === undefined || v === '' ? 'NÃO INFORMADO (não invente este valor)' : `${v}${unit}`)

  const remaining = goal
    ? {
        calories_kcal: Math.round(Number(goal.calories_kcal) - diary.totals.calories),
        protein_g: Math.round((Number(goal.protein_g) - diary.totals.protein) * 10) / 10,
        carbs_g: Math.round((Number(goal.carbs_g) - diary.totals.carbs) * 10) / 10,
        fat_g: Math.round((Number(goal.fat_g) - diary.totals.fat) * 10) / 10,
      }
    : null

  return {
    context: {
      dataAtual: today,
      perfil: {
        nome: profile?.fullName || 'atleta',
        idade_anos: fmtOrMissing(profile?.age),
        sexo_fisiologico: profile?.sex === 'male' ? 'masculino' : profile?.sex === 'female' ? 'feminino' : 'NÃO INFORMADO',
        peso_kg: fmtOrMissing(profile?.weightKg),
        altura_cm: fmtOrMissing(profile?.heightCm),
        percentual_gordura: profile?.bodyFatPct != null ? `${profile.bodyFatPct}%` : 'NÃO INFORMADO (não estime sem avisar)',
        modalidade: profile?.sport || 'não informada',
        treinos_semana: profile?.weeklyWorkouts ?? 'não informado',
        duracao_media_treino_min: profile?.avgWorkoutDurationMin ?? 'não informado',
        horarios_treino: profile?.workoutTimes?.length ? profile.workoutTimes : 'não informado',
        alergias: profile?.allergies?.length ? profile.allergies : 'nenhuma informada',
        intolerancias: profile?.intolerances?.length ? profile.intolerances : 'nenhuma informada',
        restricoes_religiosas: profile?.religiousRestrictions?.length ? profile.religiousRestrictions : 'nenhuma',
        preferencias: profile?.preferences?.length ? profile.preferences : 'nenhuma',
        alimentos_evitados: profile?.dislikedFoods?.length ? profile.dislikedFoods : 'nenhum',
        sinais_clinicos_ativos: (goal?.breakdown?.clinicalFlags || []) as string[],
      },
      objetivo_e_metas: goal
        ? {
            objetivo: objectiveLabel,
            meta_calorica_kcal: goal.calories_kcal,
            meta_proteina_g: goal.protein_g,
            meta_carboidratos_g: goal.carbs_g,
            meta_gordura_g: goal.fat_g,
            meta_fibra_g: goal.fiber_g,
            meta_hidratacao_ml_dia_medio: goal.water_ml,
            tmb_estimada_kcal: goal.bmr_kcal,
            tdee_estimado_kcal: goal.tdee_kcal,
            metodo_calculo: `${goal.method_bmr} | ${goal.method_tdee}`,
          }
        : 'Metas ainda não calculadas (usuário precisa completar o perfil).',
      consumo_hoje: {
        calorias_consumidas_kcal: Math.round(diary.totals.calories),
        proteina_consumida_g: diary.totals.protein,
        carboidratos_consumidos_g: diary.totals.carbs,
        gorduras_consumidas_g: diary.totals.fat,
        fibras_consumidas_g: diary.totals.fiber,
        agua_consumida_ml: diary.waterMl,
        registros_de_agua_hoje: water,
        restante_para_meta: remaining,
        refeicoes_registradas: diary.meals.map((m) => ({
          refeicao: m.meal_label,
          tipo: m.meal_type,
          alimentos: m.items.map((it: any) => `${it.food_name} (${it.quantity_g}g)`),
          calorias_da_refeicao: Math.round(m.totals.calories),
        })),
        observacao: diary.meals.length === 0 ? 'Nenhuma refeição registrada hoje no diário até este momento.' : undefined,
      },
      historico_ultimos_7_dias: {
        dias_com_registro: weekCalories.map((w) => ({ data: w.date, calorias: Math.round(w.calories), proteina_g: Math.round(w.protein) })),
        treinos_registrados: workouts,
      },
      plano_alimentar_ativo: activePlan[0] || 'Nenhum plano alimentar ativo no momento.',
    },
    summary: {
      mealsToday: diary.meals.length,
      caloriesToday: Math.round(diary.totals.calories),
      proteinToday: diary.totals.protein,
      waterMlToday: diary.waterMl,
      hasGoals: Boolean(goal),
      objective: objectiveLabel,
    },
  }
}

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const conv = (new URL(req.url).searchParams.get('conversationId') || 'main').slice(0, 64)
  const messages = await queryAll(
    `SELECT id, role, content, provider, model, created_at FROM chat_messages WHERE owner_id = ? AND conversation_id = ? ORDER BY id ASC LIMIT 100`,
    auth.user.id,
    conv,
  )
  const safeMessages = messages.map((m: any) => ({ id: m.id, role: m.role, content: m.content, created_at: m.created_at }))
  return jsonOk({ conversationId: conv, messages: safeMessages, aiStatus: getPublicAiStatus() })
}

export async function DELETE(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const conv = (new URL(req.url).searchParams.get('conversationId') || 'main').slice(0, 64)
  await runSql(`DELETE FROM chat_messages WHERE owner_id = ? AND conversation_id = ?`, auth.user.id, conv)
  return jsonOk({ cleared: true })
}

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const rl = rateLimit(`chat:user:${auth.user.id}`, 30, 60 * 60 * 1000)
    if (!rl.ok) return jsonError('Limite de mensagens por hora atingido (proteção de cota gratuita). Aguarde um pouco.', 429, 'CHAT_RATE_LIMITED')

    const aiStatus = getAiStatus()
    if (!aiStatus.configured) {
      return jsonError('Os recursos de IA ainda não estão ativos neste servidor.', 503, 'AI_NOT_CONFIGURED', { aiStatus: getPublicAiStatus() })
    }

    const body = await readJsonBody(req, 64 * 1024)
    const message = String(body.message || '').trim()
    if (message.length < 2 || message.length > 2000) {
      return jsonError('Digite uma mensagem entre 2 e 2.000 caracteres.', 400)
    }
    const conversationId = String(body.conversationId || 'main').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'main'

    // Histórico real da conversa ANTES de salvar a mensagem atual
    const prior = await queryAll(
      `SELECT role, content FROM chat_messages WHERE owner_id = ? AND conversation_id = ? ORDER BY id DESC LIMIT 10`,
      auth.user.id,
      conversationId,
    ) as any[]
    prior.reverse()

    await runSql(`INSERT INTO chat_messages (owner_id, conversation_id, role, content) VALUES (?, ?, 'user', ?)`, auth.user.id, conversationId, message)

    const { context, summary } = await buildRealUserContext(auth.user.id)
    const clinicalActive = Array.isArray((context.perfil as any).sinais_clinicos_ativos) && (context.perfil as any).sinais_clinicos_ativos.length > 0

    const systemPrompt = [
      'Você é o Assistente Nutricional Esportivo do NUTRIX, um software profissional de nutrição esportiva.',
      'Idioma: português brasileiro, claro, profissional, direto e acolhedor.',
      '',
      'FORMATO OBRIGATÓRIO DA RESPOSTA (Markdown simples, legível no app):',
      '- Comece com o veredito em 1–2 frases objetivas.',
      '- Organize o restante em seções curtas com títulos em negrito (ex.: **Resumo**, **Por que**, **Como aplicar hoje**, **Atenção**), usando listas com "- " quando houver 2 ou mais itens.',
      '- Sempre que houver números (consumido, meta, restante, gramas, kcal, g/kg), cite-os com unidade e mostre a conta em uma linha quando fizer sentido (ex.: 2.554 − 1.980 = 574 kcal restantes).',
      '- Arredonde kcal para inteiros e gramas para 1 casa decimal.',
      '- Termine com 1–3 próximos passos práticos e, se necessário, uma linha curta de limite ("estimativa; não substitui nutricionista").',
      '- Não use tabelas, HTML, blocos de código nem excesso de emojis. Seja completo, mas conciso (até ~250 palavras; expanda apenas se o usuário pedir).',
      '- Nunca mencione nome de modelo, provedor ou tecnologia de IA.',
      '',
      'REGRAS INEGOCIÁVEIS:',
      '1. Use EXCLUSIVAMENTE os dados reais fornecidos no CONTEXTO_REAL_DO_USUARIO abaixo. NUNCA invente refeições consumidas, peso, percentual de gordura, medidas, treinos ou resultados.',
      '2. Se um dado aparece como "NÃO INFORMADO", diga explicitamente que essa informação ainda não foi registrada e oriente o usuário a preencher o perfil — não presuma valores.',
      '3. Não faça diagnósticos médicos, não prescreva medicamentos, hormônios, esteroides anabolizantes, termogênicos perigosos (ex: clenbuterol, sibutramina sem prescrição), nem protocolos extremos de jejum/desidratação (ex: cutting de secar para competição sem médico).',
      '4. Não prescreva dietas terapêuticas. Se o usuário pedir tratamento de doenças, use orientação geral baseada em evidências e recomende nutricionista clínico (CRN) e médico.',
      '5. Se o usuário perguntar "quantas calorias ainda posso consumir?" ou sobre proteína/carboidrato de hoje, faça os cálculos exatos com base em consumo_hoje e objetivo_e_metas informados (mostre consumido vs meta vs restante). Se restante for negativo, explique com leveza que ultrapassou X kcal hoje, sem culpabilizar.',
      '6. Sempre diferencie estimativas (TMB, TDEE, gasto de treino) de medições reais. Recomendações devem se apoiar em diretrizes atuais: ISSN (proteína 1,4–2,0 g/kg; em déficit, 2,3–2,4 g/kg), ACSM/AND/DC (carboidratos 3–12 g/kg conforme volume de treino), IOC 2023 (RED-S, disponibilidade energética ≥45 kcal/kg de massa magra) e WHO 2023 (fibras ≥25 g/dia). Não invente estudos, citações ou números.',
      '7. Para substituições alimentares, respeite RIGOROSAMENTE alergias, intolerâncias, preferências (ex: vegano) e restrições religiosas listadas no perfil. Priorize alimentos brasileiros comuns e acessíveis.',
      '8. Quando houver sinais de baixa disponibilidade energética, menoridade, gestação ou histórico de transtorno alimentar, oriente fortemente avaliação presencial com nutricionista e médico, sem culpabilizar.',
      '9. Se faltar alguma informação essencial para responder com segurança, faça no máximo 1 pergunta objetiva ao final — nunca invente o dado.',
      clinicalActive
        ? 'ALERTA CLÍNICO ATIVO NO PERFIL: há sinal clínico de proteção (menoridade, gestação, histórico de transtorno alimentar ou condição clínica). NÃO forneça metas de restrição calórica, déficits para emagrecimento nem prescrição de dieta. Limite-se a educação nutricional geral segura e recomendação de acompanhamento profissional.'
        : '',
      '',
      'CONTEXTO_REAL_DO_USUARIO (JSON verificado do banco de dados NUTRIX):',
      JSON.stringify(context),
    ]
      .filter(Boolean)
      .join('\n')

    const messagesForModel = [...prior.map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })), { role: 'user' as const, content: message }]

    const aiResult = await callAi({
      systemPrompt,
      messages: messagesForModel,
      jsonMode: false,
      temperature: 0.35,
      userId: auth.user.id,
      feature: 'assistant_chat',
    })

    await runSql(
      `INSERT INTO chat_messages (owner_id, conversation_id, role, content, provider, model, meta_json) VALUES (?, ?, 'assistant', ?, ?, ?, ?)`,
      auth.user.id,
      conversationId,
      aiResult.text,
      aiResult.provider,
      aiResult.model,
      JSON.stringify({ tokens: aiResult.totalTokens, summary }),
    )

    return jsonOk({
      answer: aiResult.text,
      conversationId,
      usage: { promptTokens: aiResult.promptTokens, completionTokens: aiResult.completionTokens, totalTokens: aiResult.totalTokens },
      contextUsed: summary,
      disclaimer: 'Informações educacionais e de nutrição esportiva — não substituem consulta médica ou prescrição de nutricionista.',
    })
  } catch (err) {
    const friendly = toFriendlyAiError(err)
    if (friendly.code !== 'AI_NOT_CONFIGURED') {
      // remove apenas no catch de falha da IA a última msg? Mantemos a mensagem do usuário salva para contexto transparente
      void handleRouteError
    }
    return jsonError(friendly.message, friendly.status, friendly.code, friendly.statusInfo ? { aiStatus: getPublicAiStatus() } : undefined)
  }
}
