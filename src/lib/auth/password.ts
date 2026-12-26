import crypto from 'node:crypto'

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 }
const KEYLEN = 64

export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('A senha deve ter pelo menos 8 caracteres.')
  }
  if (password.length > 128) {
    throw new Error('A senha deve ter no máximo 128 caracteres.')
  }
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, KEYLEN, SCRYPT_PARAMS).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [algo, salt, expectedHex] = String(stored || '').split('$')
    if (algo !== 'scrypt' || !salt || !expectedHex) return false
    const expected = Buffer.from(expectedHex, 'hex')
    const actual = crypto.scryptSync(String(password), salt, expected.length, SCRYPT_PARAMS)
    if (actual.length !== expected.length) return false
    return crypto.timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
