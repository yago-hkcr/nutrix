/**
 * Utilitários puros de comparação de versões (sem dependências de navegador/React),
 * usados pelo atualizador do app Android e pelos testes unitários.
 */

/** Converte "v1.2.3" / "1.2.3-beta" em [major, minor, patch]. */
export function parseVersion(version: string): [number, number, number] {
  const parts = String(version || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[.\-+]/)
  const num = (x: string | undefined): number => {
    const n = parseInt(x || '0', 10)
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  return [num(parts[0]), num(parts[1]), num(parts[2])]
}

/** True quando `latest` é uma versão mais nova que `current` (ex.: 1.2.2 > 1.2.1; 1.10.0 > 1.9.9). */
export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}
