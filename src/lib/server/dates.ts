/**
 * Datas e horas no fuso do aplicativo (padrão: America/Sao_Paulo).
 *
 * Em servidores que rodam em UTC (ex.: Render), usar o fuso local do servidor faria
 * o "hoje" virar às 21h no horário de Brasília, zerando o dashboard e separando o
 * diário do usuário. Estes helpers mantêm o dia consistente com o usuário brasileiro.
 */

export const APP_TIMEZONE = process.env.APP_TIMEZONE || 'America/Sao_Paulo'

const appDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const appTimeFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: APP_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/** Data de hoje (YYYY-MM-DD) no fuso do aplicativo. */
export function todayStr(): string {
  return appDateFmt.format(new Date())
}

/** Data (YYYY-MM-DD) no fuso do aplicativo deslocada em N dias (ex.: -13 = 13 dias atrás). */
export function dateStrOffset(daysOffset: number): string {
  // Meio-dia UTC evita virada de dia por fuso/horário de verão ao somar dias
  const base = new Date(`${todayStr()}T12:00:00Z`)
  base.setUTCDate(base.getUTCDate() + daysOffset)
  return appDateFmt.format(base)
}

/** Hora atual (HH:MM) no fuso do aplicativo. */
export function nowTimeStr(): string {
  return appTimeFmt.format(new Date())
}
