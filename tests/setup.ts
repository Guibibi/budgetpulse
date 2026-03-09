import { webcrypto } from 'node:crypto'

globalThis.defineEventHandler = (handler: unknown) => handler
globalThis.defineNitroPlugin = (handler: unknown) => handler
globalThis.createError = (details: { statusMessage?: string, message?: string }) => {
  const message = details.statusMessage ?? details.message ?? 'Unexpected error'
  const error = new Error(message) as Error & { [key: string]: unknown }
  Object.assign(error, details)
  return error
}
globalThis.crypto ??= webcrypto as Crypto
