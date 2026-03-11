import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12 // 96-bit IV recommended for GCM
const AUTH_TAG_LENGTH = 16 // 128-bit auth tag

function getKey(): Buffer {
  const config = useRuntimeConfig()
  const raw = config.encryptionKey

  if (!raw) {
    throw new Error('NUXT_ENCRYPTION_KEY is not set')
  }

  if (raw.length === 64 && /^[0-9a-fA-F]+$/.test(raw)) {
    // 64 hex chars → 32 bytes
    return Buffer.from(raw, 'hex')
  }

  if (raw.length === 32) {
    // 32 UTF-8 chars → 32 bytes
    return Buffer.from(raw, 'utf8')
  }

  throw new Error(
    `NUXT_ENCRYPTION_KEY has invalid length (${raw.length}). ` +
      'Expected either 64 hex characters (32 bytes) or 32 UTF-8 characters.',
  )
}

/**
 * Encrypts a plaintext string using AES-256-GCM.
 * Returns a colon-delimited hex string: `iv:authTag:ciphertext`
 */
export function encrypt(plaintext: string): string {
  const key = getKey()
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH })

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()

  return [iv.toString('hex'), authTag.toString('hex'), encrypted.toString('hex')].join(':')
}

/**
 * Decrypts a string produced by `encrypt`.
 * Expects the format `iv:authTag:ciphertext` (all hex-encoded).
 */
export function decrypt(ciphertext: string): string {
  const parts = ciphertext.split(':')
  if (parts.length !== 3) {
    throw new Error('Invalid ciphertext format. Expected "iv:authTag:ciphertext".')
  }

  const [ivHex, authTagHex, dataHex] = parts as [string, string, string]
  const key = getKey()
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const data = Buffer.from(dataHex, 'hex')

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH })
  decipher.setAuthTag(authTag)

  const decrypted = Buffer.concat([decipher.update(data), decipher.final()])
  return decrypted.toString('utf8')
}
