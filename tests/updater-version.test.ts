import { describe, expect, it } from 'vitest'
import { isNewerVersion, parseVersion } from '../src/lib/client/version'

describe('atualizador do app — comparação de versões', () => {
  it('interpreta versões com prefixo v e sufixos', () => {
    expect(parseVersion('v1.2.2')).toEqual([1, 2, 2])
    expect(parseVersion('1.10.0-beta')).toEqual([1, 10, 0])
    expect(parseVersion('')).toEqual([0, 0, 0])
  })

  it('detecta versões mais novas corretamente', () => {
    expect(isNewerVersion('1.2.2', '1.2.1')).toBe(true)
    expect(isNewerVersion('v1.3.0', '1.2.9')).toBe(true)
    expect(isNewerVersion('1.10.0', '1.9.9')).toBe(true)
    expect(isNewerVersion('2.0.0', '1.99.99')).toBe(true)
  })

  it('não considera atualização quando a versão é igual ou mais antiga', () => {
    expect(isNewerVersion('1.2.1', '1.2.1')).toBe(false)
    expect(isNewerVersion('1.2.0', '1.2.1')).toBe(false)
    expect(isNewerVersion('1.9.9', '1.10.0')).toBe(false)
    expect(isNewerVersion('', '1.2.1')).toBe(false)
  })
})
