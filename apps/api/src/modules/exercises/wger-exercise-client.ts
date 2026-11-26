import { ExerciseEnrichmentResponseSchema, ExerciseExternalReferencesSchema } from '@trakia/contracts'
import type {
  ExerciseContentAttribution,
  ExerciseEnrichmentResponse,
  ExerciseExternalReference,
} from '@trakia/contracts'
import { getWgerApiOrigin } from '../../config/runtime-config.js'

const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_LIMIT = 256
const REQUEST_TIMEOUT_MS = 4_000
const MAX_RETRY_AFTER_MS = 24 * 60 * 60 * 1000

type JsonObject = Record<string, unknown>
type ProviderContent = NonNullable<ExerciseEnrichmentResponse['content']>
type CacheEntry = { value: unknown; expiresAt: number }
type ProviderJson = { body: JsonObject; cacheTtlMs: number }
type Fetcher = typeof fetch

class ProviderUnavailableError extends Error {
  constructor(readonly retryAfterSeconds?: number) {
    super('The wger provider is temporarily unavailable.')
  }
}

class ProviderNotFoundError extends Error {}

export class WgerExerciseClient {
  private readonly cache = new Map<string, CacheEntry>()
  private readonly inFlight = new Map<string, Promise<unknown>>()
  private readonly retryUntil = new Map<string, number>()
  private readonly cacheTtlByValue = new WeakMap<object, number>()

  constructor(
    private readonly fetcher: Fetcher = (...args) => fetch(...args),
    private readonly now: () => number = () => Date.now(),
  ) {}

  async enrich(
    exerciseKey: string,
    exerciseName: string,
    externalReferences: ExerciseExternalReference[] | undefined,
  ): Promise<ExerciseEnrichmentResponse> {
    const parsedReferences = ExerciseExternalReferencesSchema.safeParse(externalReferences)
    if (!parsedReferences.success) {
      return makeResponse(exerciseKey, exerciseName, 'reference_missing')
    }
    const reference = parsedReferences.data?.find(({ provider }) => provider === 'wger')
    if (!reference || reference.provider !== 'wger') {
      return makeResponse(exerciseKey, exerciseName, 'reference_missing')
    }

    try {
      const providerContent = await this.cached(`exercise:${reference.externalId}`, () =>
        this.loadExercise(reference.externalId),
      )
      const hasContent = Boolean(
        providerContent.name ||
        providerContent.description ||
        providerContent.mainImage ||
        providerContent.additionalImages.length,
      )
      if (!hasContent) return makeResponse(exerciseKey, exerciseName, 'no_content', reference)
      return ExerciseEnrichmentResponseSchema.parse({
        exerciseKey,
        exerciseName,
        status: 'available',
        reference,
        content: providerContent,
      })
    } catch (error) {
      if (error instanceof ProviderNotFoundError)
        return makeResponse(exerciseKey, exerciseName, 'not_found', reference)
      const retryAfterSeconds =
        error instanceof ProviderUnavailableError ? error.retryAfterSeconds : undefined
      return makeResponse(exerciseKey, exerciseName, 'temporarily_unavailable', reference, retryAfterSeconds)
    }
  }

  private async loadExercise(externalId: number): Promise<ProviderContent> {
    const info = await this.getJson(`/api/v2/exerciseinfo/${externalId}/`, true)
    const exercise = parseExerciseInfo(info.body, externalId)
    const [languages, licenses] = await Promise.all([this.languageMap(), this.licenseMap()])
    const sortedTranslations = [...exercise.translations].sort((left, right) => {
      const rank = (shortName: string | undefined) => (shortName === 'es' ? 0 : shortName === 'en' ? 1 : 2)
      return rank(languages.get(left.language)) - rank(languages.get(right.language))
    })
    const translation = sortedTranslations.find((candidate) =>
      makeAttribution(candidate, candidate.license ? licenses.get(candidate.license) : undefined),
    )
    const content: ProviderContent = { additionalImages: [] }
    if (translation) {
      const translationLicense = translation.license ? licenses.get(translation.license) : undefined
      const translationAttribution = makeAttribution(translation, translationLicense)
      if (translationAttribution && translation.name) {
        content.name = translation.name
        content.nameAttribution = translationAttribution
        const description = plainText(translation.description ?? '')
        if (description) {
          content.description = description
          content.descriptionAttribution = translationAttribution
        }
      }
    }

    const images = exercise.images
      .map((image) => ({
        isMain: image.is_main,
        normalized: normalizeImage(image, licenses),
      }))
      .filter((image): image is { isMain: boolean; normalized: NonNullable<typeof image.normalized> } =>
        Boolean(image.normalized),
      )
    const mainImage = images.find((image) => image.isMain)
    if (mainImage) {
      content.mainImage = mainImage.normalized
      content.additionalImages = images
        .filter((image) => image !== mainImage)
        .map(({ normalized }) => normalized)
    } else {
      content.additionalImages = images.map(({ normalized }) => normalized)
    }
    this.cacheTtlByValue.set(content, info.cacheTtlMs)
    return content
  }

  private async languageMap(): Promise<Map<number, string>> {
    return this.cached('languages', async () => {
      const response = await this.getJson('/api/v2/language/?limit=999')
      const list = parseList(response.body, 'short_name', 'full_name')
      const result = new Map(list.map((item) => [item.id, item.short_name.toLowerCase()]))
      this.cacheTtlByValue.set(result, response.cacheTtlMs)
      return result
    })
  }

  private async licenseMap(): Promise<Map<number, { name: string; url: string }>> {
    return this.cached('licenses', async () => {
      const response = await this.getJson('/api/v2/license/?limit=999')
      const list = parseList(response.body, 'short_name', 'url')
      const licenses = new Map<number, { name: string; url: string }>()
      for (const item of list) {
        const url = safeHttpsUrl(item.url)
        if (item.short_name.trim() && url) licenses.set(item.id, { name: item.short_name.trim(), url })
      }
      this.cacheTtlByValue.set(licenses, response.cacheTtlMs)
      return licenses
    })
  }

  private async getJson(path: string, missingMeansNotFound = false): Promise<ProviderJson> {
    const origin = getWgerApiOrigin()
    const retry = this.retryUntil.get(origin) ?? 0
    if (retry > this.now())
      throw new ProviderUnavailableError(Math.max(1, Math.ceil((retry - this.now()) / 1000)))

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const response = await this.fetcher(new URL(path, `${origin}/`), {
        method: 'GET',
        headers: { accept: 'application/json' },
        redirect: 'error',
        signal: controller.signal,
      })
      if (response.status === 404) {
        if (missingMeansNotFound) throw new ProviderNotFoundError()
        throw new ProviderUnavailableError()
      }
      if (response.status === 429) {
        const retryAfter = parseRetryAfter(response.headers.get('retry-after'), this.now())
        if (retryAfter) this.retryUntil.set(origin, this.now() + retryAfter * 1000)
        throw new ProviderUnavailableError(retryAfter)
      }
      if (!response.ok) throw new ProviderUnavailableError()
      let value: unknown
      try {
        value = await response.json()
      } catch {
        throw new ProviderUnavailableError()
      }
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ProviderUnavailableError()
      return {
        body: value as JsonObject,
        cacheTtlMs: providerCacheTtl(
          response.headers.get('cache-control'),
          response.headers.get('expires'),
          response.headers.get('age'),
          this.now(),
        ),
      }
    } catch (error) {
      if (error instanceof ProviderNotFoundError || error instanceof ProviderUnavailableError) throw error
      throw new ProviderUnavailableError()
    } finally {
      clearTimeout(timeout)
    }
  }

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const now = this.now()
    const entry = this.cache.get(key)
    if (entry && entry.expiresAt > now) {
      this.cache.delete(key)
      this.cache.set(key, entry)
      return entry.value as T
    }
    if (entry) this.cache.delete(key)

    const pending = this.inFlight.get(key)
    if (pending) return pending as Promise<T>

    const promise = load().then((value) => {
      const ttl = this.cacheTtlByValue.get(value as object) ?? CACHE_TTL_MS
      if (ttl > 0) {
        this.cache.set(key, { value, expiresAt: this.now() + ttl })
        while (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value as string)
      }
      return value
    })
    this.inFlight.set(key, promise)
    try {
      return await promise
    } finally {
      if (this.inFlight.get(key) === promise) this.inFlight.delete(key)
    }
  }
}

function parseExerciseInfo(
  value: JsonObject,
  expectedId: number,
): {
  id: number
  translations: WgerTranslation[]
  images: WgerImage[]
} {
  if (
    value.id !== expectedId ||
    !Array.isArray(value.translations) ||
    !Array.isArray(value.images) ||
    !value.translations.every(isTranslation) ||
    !value.images.every(isImage)
  ) {
    throw new ProviderUnavailableError()
  }
  return {
    id: expectedId,
    translations: value.translations as WgerTranslation[],
    images: value.images as WgerImage[],
  }
}

interface WgerTranslation extends JsonObject {
  language: number
  name: string
  description?: string
  license?: number
  license_title?: string
  license_object_url?: string
  license_author?: string
  license_author_url?: string
  license_derivative_source_url?: string
}

interface WgerImage extends JsonObject {
  image: string
  thumbnails?: { small?: string; medium?: string } | null
  is_main: boolean
  license?: number
  license_title?: string
  license_object_url?: string
  license_author?: string
  license_author_url?: string
  license_derivative_source_url?: string
}

function isTranslation(value: unknown): value is WgerTranslation {
  if (!isObject(value)) return false
  return Number.isSafeInteger(value.language) && typeof value.name === 'string'
}

function isImage(value: unknown): value is WgerImage {
  if (!isObject(value)) return false
  return typeof value.image === 'string' && typeof value.is_main === 'boolean'
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseList(
  value: JsonObject,
  primaryField: string,
  secondaryField: string,
): Array<{
  id: number
  short_name: string
  url: string
}> {
  if (!Array.isArray(value.results)) throw new ProviderUnavailableError()
  const list = value.results.filter(
    (item): item is JsonObject =>
      isObject(item) &&
      Number.isSafeInteger(item.id) &&
      typeof item[primaryField] === 'string' &&
      typeof item[secondaryField] === 'string',
  )
  return list.map((item) => ({
    id: item.id as number,
    short_name: item[primaryField] as string,
    url: item[secondaryField] as string,
  }))
}

function normalizeImage(
  image: WgerImage,
  licenses: Map<number, { name: string; url: string }>,
): ProviderContent['mainImage'] | undefined {
  if (!image.license || !image.license_author?.trim()) return undefined
  const license = licenses.get(image.license)
  const attribution = makeAttribution(image, license, safeMediaUrl(image.image))
  if (!attribution) return undefined
  const candidates = [image.thumbnails?.medium, image.thumbnails?.small, image.image]
  const url = candidates.map((candidate) => candidate && safeMediaUrl(candidate)).find(Boolean)
  return url ? { url, attribution } : undefined
}

function makeAttribution(
  source: JsonObject,
  license?: { name: string; url: string },
  fallbackSourceUrl?: string,
): ExerciseContentAttribution | undefined {
  const author = typeof source.license_author === 'string' ? source.license_author.trim() : ''
  if (!license || !author) return undefined
  const attribution: ExerciseContentAttribution = {
    author,
    license: license.name,
    licenseUrl: license.url,
  }
  const title = typeof source.license_title === 'string' ? source.license_title.trim() : ''
  const sourceUrl =
    safeHttpsUrl(source.license_object_url) ??
    safeHttpsUrl(source.license_derivative_source_url) ??
    fallbackSourceUrl
  const authorUrl = safeHttpsUrl(source.license_author_url)
  if (title) attribution.title = title
  if (sourceUrl) attribution.sourceUrl = sourceUrl
  if (authorUrl) attribution.authorUrl = authorUrl
  return attribution
}

function safeMediaUrl(value: string): string | undefined {
  const origin = getWgerApiOrigin()
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (
    url.protocol !== 'https:' ||
    url.origin !== origin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.pathname.startsWith('/media/exercise-images/') ||
    url.pathname.split('/').includes('..')
  ) {
    return undefined
  }
  return url.toString()
}

function safeHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return undefined
    return url.toString()
  } catch {
    return undefined
  }
}

function plainText(value: string): string {
  return value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|ol|ul)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim()
}

function parseRetryAfter(value: string | null, now: number): number | undefined {
  if (!value) return undefined
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - now) / 1000)
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined
  return Math.min(seconds, MAX_RETRY_AFTER_MS / 1000)
}

function providerCacheTtl(
  cacheControl: string | null,
  expires: string | null,
  age: string | null,
  now: number,
): number {
  let ttl = CACHE_TTL_MS
  if (cacheControl && /(?:^|,)\s*(?:no-store|no-cache|private)\b/i.test(cacheControl)) return 0
  const maxAge =
    cacheControl?.match(/(?:^|,)\s*s-maxage=(\d+)/i) ?? cacheControl?.match(/(?:^|,)\s*max-age=(\d+)/i)
  if (maxAge) {
    const ageSeconds = age && /^\d+$/.test(age) ? Number(age) : 0
    ttl = Math.min(ttl, Math.max(0, Number(maxAge[1]) - ageSeconds) * 1000)
  }
  if (expires) {
    const expiresAt = Date.parse(expires)
    if (Number.isFinite(expiresAt)) ttl = Math.min(ttl, Math.max(0, expiresAt - now))
  }
  return ttl
}

function makeResponse(
  exerciseKey: string,
  exerciseName: string,
  status: ExerciseEnrichmentResponse['status'],
  reference?: ExerciseEnrichmentResponse['reference'],
  retryAfterSeconds?: number,
): ExerciseEnrichmentResponse {
  return ExerciseEnrichmentResponseSchema.parse({
    exerciseKey,
    exerciseName,
    status,
    ...(reference ? { reference } : {}),
    ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
  })
}
