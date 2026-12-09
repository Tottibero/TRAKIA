const DEFAULT_PORT = 3033
const DEFAULT_CORS_ORIGINS = ['http://localhost:5173']
const DEFAULT_WGER_API_ORIGIN = 'https://wger.de'
export const JWT_ISSUER = 'trakia-api'
export const JWT_AUDIENCE = 'trakia-web'
export const JWT_LIFETIME_SECONDS = 12 * 60 * 60

export function getJwtSecret(value: string | undefined = process.env.JWT_SECRET): string {
  if (!value || Buffer.byteLength(value, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes.')
  }
  return value
}

export function getPort(value: string | undefined = process.env.PORT): number {
  if (value === undefined) return DEFAULT_PORT

  if (!/^\d+$/.test(value)) {
    throw new Error('PORT must be an integer between 1 and 65535.')
  }

  const port = Number(value)

  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.')
  }

  return port
}

export function getCorsOrigins(value: string | undefined = process.env.CORS_ORIGINS): string[] {
  if (value === undefined) return DEFAULT_CORS_ORIGINS

  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one allowed origin.')
  }

  for (const origin of origins) {
    let parsed: URL
    try {
      parsed = new URL(origin)
    } catch {
      throw new Error('CORS_ORIGINS must contain valid HTTP(S) origins.')
    }
    if (
      !['http:', 'https:'].includes(parsed.protocol) ||
      parsed.origin !== origin ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error('CORS_ORIGINS must contain valid HTTP(S) origins without paths or credentials.')
    }
  }

  return [...new Set(origins)]
}

export function getTrustedProxies(value: string | undefined = process.env.TRUSTED_PROXIES): string[] {
  if (value === undefined || value.trim() === '') return []
  return [
    ...new Set(
      value
        .split(',')
        .map((proxy) => proxy.trim())
        .filter(Boolean),
    ),
  ]
}

export function getWgerApiOrigin(value: string | undefined = process.env.WGER_API_ORIGIN): string {
  const input = value ?? DEFAULT_WGER_API_ORIGIN
  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw new Error('WGER_API_ORIGIN must be a valid HTTPS origin.')
  }
  if (
    url.protocol !== 'https:' ||
    url.origin !== input ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('WGER_API_ORIGIN must be an HTTPS origin without credentials, path, query, or fragment.')
  }
  return url.origin
}
