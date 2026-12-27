import { guardApi } from '@/lib/server/guard'
import { handleRouteError, isValidDateStr, jsonError, jsonOk, readJsonBody, toNumberOrNull } from '@/lib/server/http'
import { queryAll, runSql, todayStr, withTransaction, params } from '@/lib/db/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const rows = await queryAll(
    `SELECT * FROM body_measurements WHERE user_id = ? ORDER BY measured_at DESC, id DESC LIMIT 500`,
    auth.user.id,
  )
  return jsonOk({ measurements: rows })
}

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 64 * 1024)
    const measuredAt = body.measuredAt && isValidDateStr(String(body.measuredAt)) ? String(body.measuredAt) : todayStr()

    const weightKg = toNumberOrNull(body.weightKg, 25, 350)
    const bodyFatPct = toNumberOrNull(body.bodyFatPct, 2, 70)
    const muscleMassKg = toNumberOrNull(body.muscleMassKg, 1, 120)
    const leanMassKg = toNumberOrNull(body.leanMassKg, 5, 200)
    const circ = body.circumferences || {}

    if (weightKg === null && bodyFatPct === null && Object.keys(circ).length === 0) {
      return jsonError('Informe ao menos peso, percentual de gordura ou uma circunferência.', 400)
    }

    const id = await withTransaction(async (tx) => {
      const res = await tx.run(
        `INSERT INTO body_measurements (user_id, measured_at, weight_kg, body_fat_pct, muscle_mass_kg, lean_mass_kg, neck_cm, waist_cm, hip_cm, chest_cm, arm_cm, thigh_cm, calf_cm, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params([
          auth.user.id,
          measuredAt,
          weightKg,
          bodyFatPct,
          muscleMassKg,
          leanMassKg,
          toNumberOrNull(circ.neck, 15, 100),
          toNumberOrNull(circ.waist, 30, 250),
          toNumberOrNull(circ.hip, 30, 250),
          toNumberOrNull(circ.chest, 30, 250),
          toNumberOrNull(circ.arm, 10, 80),
          toNumberOrNull(circ.thigh, 20, 120),
          toNumberOrNull(circ.calf, 15, 80),
          body.notes ? String(body.notes).slice(0, 300) : null,
        ]),
      )
      // Atualiza o peso/bf atual do perfil se a data for hoje ou posterior ao último registro
      const profile = (await tx.get(`SELECT weight_kg FROM athlete_profiles WHERE user_id = ?`, [auth.user.id])) as any
      if (profile) {
        await tx.run(
          `UPDATE athlete_profiles SET
            weight_kg = COALESCE(?, weight_kg),
            body_fat_pct = COALESCE(?, body_fat_pct),
            lean_mass_kg = COALESCE(?, lean_mass_kg),
            muscle_mass_kg = COALESCE(?, muscle_mass_kg),
            updated_at = datetime('now')
           WHERE user_id = ?`,
          params([weightKg, bodyFatPct, leanMassKg, muscleMassKg, auth.user.id]),
        )
      }
      await tx.run(
        `INSERT INTO progress_history (owner_id, recorded_at, weight_kg, body_fat_pct, lean_mass_kg, waist_cm, notes)
         VALUES (?, ?, ?, ?, ?, ?, 'Avaliação corporal registrada')`,
        params([auth.user.id, measuredAt, weightKg, bodyFatPct, leanMassKg, toNumberOrNull(circ.waist, 30, 250)]),
      )
      return Number(res.lastInsertRowid)
    })

    void runSql
    return jsonOk({ id, measurements: await queryAll(`SELECT * FROM body_measurements WHERE user_id = ? ORDER BY measured_at DESC, id DESC`, auth.user.id) }, 201)
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const id = Number(new URL(req.url).searchParams.get('id'))
  if (!Number.isInteger(id) || id <= 0) return jsonError('ID inválido.', 400)
  const res = await runSql(`DELETE FROM body_measurements WHERE id = ? AND user_id = ?`, id, auth.user.id)
  if (res.changes === 0) return jsonError('Registro não encontrado ou sem permissão.', 404)
  return jsonOk({ deleted: true })
}
