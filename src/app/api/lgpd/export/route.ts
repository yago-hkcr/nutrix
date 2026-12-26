import { guardApi } from '@/lib/server/guard'
import { jsonOk } from '@/lib/server/http'
import { queryAll, queryOne, todayStr } from '@/lib/db/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const uid = auth.user.id

  // Portabilidade LGPD (Art. 18, V): exportação integral dos dados do titular, sem senha/sessões
  const data = {
    exportadoEm: new Date().toISOString(),
    controlador: 'NUTRIX — Plataforma Inteligente de Nutrição Esportiva',
    usuario: queryOne(`SELECT id, name, email, locale, created_at FROM users WHERE id = ?`, uid),
    perfilAtleta: queryOne(`SELECT * FROM athlete_profiles WHERE user_id = ?`, uid),
    medicoesCorporais: queryAll(`SELECT * FROM body_measurements WHERE user_id = ?`, uid),
    metasNutricionais: queryAll(`SELECT * FROM nutrition_goals WHERE owner_id = ?`, uid),
    diarioAlimentar: queryAll(
      `SELECT d.*, i.id as item_id, i.food_name, i.quantity_g, i.calories, i.protein_g, i.carbs_g, i.fat_g, i.fiber_g
       FROM food_diary d LEFT JOIN food_diary_items i ON i.diary_id = d.id WHERE d.owner_id = ?`,
      uid,
    ),
    receitas: queryAll(`SELECT * FROM recipes WHERE owner_id = ?`, uid),
    planosAlimentares: queryAll(`SELECT * FROM meal_plans WHERE owner_id = ?`, uid),
    treinos: queryAll(`SELECT * FROM training_sessions WHERE owner_id = ?`, uid),
    hidratacao: queryAll(`SELECT * FROM hydration_logs WHERE owner_id = ?`, uid),
    historicoProgresso: queryAll(`SELECT * FROM progress_history WHERE owner_id = ?`, uid),
    alimentosCustomizados: queryAll(`SELECT * FROM food_items WHERE owner_id = ?`, uid),
  }

  return new Response(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="nutrix-dados-pessoais-${todayStr()}.json"`,
    },
  })
}

void jsonOk
