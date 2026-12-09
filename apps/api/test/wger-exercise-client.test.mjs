import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WgerExerciseClient } from '../dist/modules/exercises/wger-exercise-client.js'

process.env.WGER_API_ORIGIN = 'https://wger.de'

const reference = { provider: 'wger', externalId: 73 }

function jsonResponse(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function info(overrides = {}) {
  return {
    id: 73,
    translations: [
      {
        language: 2,
        name: 'Bench Press',
        description: '<p>English description</p>',
        license: 1,
        license_author: 'English author',
      },
      {
        language: 4,
        name: 'Press de banca',
        description: '<p>Empuja <strong>la barra</strong>.</p><script>alert(1)</script>',
        license: 1,
        license_author: 'Autora',
        license_title: 'Guía de press',
        license_derivative_source_url: 'https://source.example/bench',
        license_author_url: 'https://authors.example/autora',
      },
    ],
    images: [
      {
        image: 'https://wger.de/media/exercise-images/73/main.jpg',
        thumbnails: {
          small: 'https://wger.de/media/exercise-images/73/main.200x200.jpg',
          medium: 'https://wger.de/media/exercise-images/73/main.400x400.jpg',
        },
        is_main: true,
        license: 1,
        license_author: 'Foto autora',
        license_title: 'Foto de press',
      },
      {
        image: 'https://wger.de/media/exercise-images/73/second.jpg',
        is_main: false,
        license: 1,
        license_author: 'Otro autor',
      },
    ],
    ...overrides,
  }
}

function standardFetcher({ exerciseInfo = info(), status = 200, malformedJson = false, cacheControl } = {}) {
  const calls = []
  const fetcher = async (url, options) => {
    const parsed = new URL(url)
    calls.push({ path: `${parsed.pathname}${parsed.search}`, options })
    if (parsed.pathname.startsWith('/api/v2/exerciseinfo/')) {
      if (malformedJson) return new Response('{', { status: 200 })
      return jsonResponse(exerciseInfo, status, {
        ...(status === 429 ? { 'retry-after': '30' } : {}),
        ...(cacheControl ? { 'cache-control': cacheControl } : {}),
      })
    }
    if (parsed.pathname === '/api/v2/language/')
      return jsonResponse({
        results: [
          { id: 2, short_name: 'en', full_name: 'English' },
          { id: 4, short_name: 'es', full_name: 'Español' },
        ],
      })
    if (parsed.pathname === '/api/v2/license/')
      return jsonResponse({
        results: [
          { id: 1, short_name: 'CC-BY-SA 4', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
        ],
      })
    throw new Error(`Unexpected request ${parsed.pathname}`)
  }
  return { calls, fetcher }
}

test('normalizes localized text and chooses a credited medium thumbnail', async () => {
  const { calls, fetcher } = standardFetcher()
  const client = new WgerExerciseClient(fetcher)
  const result = await client.enrich('bench-press', 'Press banca TRAKIA', [reference])

  assert.equal(result.status, 'available')
  assert.equal(result.exerciseName, 'Press banca TRAKIA')
  assert.equal(result.content.name, 'Press de banca')
  assert.equal(result.content.description, 'Empuja la barra.')
  assert.equal(result.content.descriptionAttribution.license, 'CC-BY-SA 4')
  assert.equal(result.content.descriptionAttribution.sourceUrl, 'https://source.example/bench')
  assert.equal(result.content.mainImage.url, 'https://wger.de/media/exercise-images/73/main.400x400.jpg')
  assert.equal(result.content.mainImage.attribution.author, 'Foto autora')
  assert.equal(
    result.content.mainImage.attribution.sourceUrl,
    'https://wger.de/media/exercise-images/73/main.jpg',
  )
  assert.equal(result.content.additionalImages.length, 1)
  assert.equal(calls.length, 3)
  assert.ok(calls.every(({ options }) => options.method === 'GET' && options.redirect === 'error'))
  assert.ok(calls.every(({ options }) => Object.keys(options.headers).length === 1))
})

test('uses English when Spanish is missing or lacks verifiable attribution', async () => {
  const spanishMissingAttribution = info({
    translations: [
      { language: 4, name: 'Nombre español', description: 'Descripción sin atribución', license: 1 },
      {
        language: 2,
        name: 'English name',
        description: 'English description',
        license: 1,
        license_author: 'Author',
      },
    ],
    images: [],
  })
  const { fetcher } = standardFetcher({ exerciseInfo: spanishMissingAttribution })
  const result = await new WgerExerciseClient(fetcher).enrich('bench-press', 'Press banca', [reference])
  assert.equal(result.content.name, 'English name')
  assert.equal(result.content.description, 'English description')
})

test('returns controlled statuses for absent, deleted, and temporarily unavailable references', async () => {
  const absent = new WgerExerciseClient(async () => {
    throw new Error('must not call provider')
  })
  assert.equal((await absent.enrich('back-squat', 'Sentadilla', undefined)).status, 'reference_missing')

  const missing = new WgerExerciseClient(async () => new Response('', { status: 404 }))
  assert.equal((await missing.enrich('bench-press', 'Press banca', [reference])).status, 'not_found')

  for (const status of [429, 503]) {
    const { fetcher } = standardFetcher({ status })
    const result = await new WgerExerciseClient(fetcher).enrich('bench-press', 'Press banca', [reference])
    assert.equal(result.status, 'temporarily_unavailable')
    if (status === 429) assert.equal(result.retryAfterSeconds, 30)
  }

  const timeout = new WgerExerciseClient(async () => {
    throw new DOMException('The operation was aborted', 'AbortError')
  })
  assert.equal(
    (await timeout.enrich('bench-press', 'Press banca', [reference])).status,
    'temporarily_unavailable',
  )
})

test('does not cache invalid JSON or unexpected exercise structures as successful content', async () => {
  const invalidJson = standardFetcher({ malformedJson: true })
  assert.equal(
    (await new WgerExerciseClient(invalidJson.fetcher).enrich('bench-press', 'Press banca', [reference]))
      .status,
    'temporarily_unavailable',
  )
  const unexpected = standardFetcher({ exerciseInfo: { id: 73, translations: 'bad', images: [] } })
  assert.equal(
    (await new WgerExerciseClient(unexpected.fetcher).enrich('bench-press', 'Press banca', [reference]))
      .status,
    'temporarily_unavailable',
  )
})

test('omits images and descriptions without sufficient attribution or permitted media URLs', async () => {
  const incomplete = info({
    translations: [{ language: 4, name: 'Nombre sin autoría', description: 'Texto sin autoría', license: 1 }],
    images: [
      {
        image: 'https://evil.example/image.jpg',
        thumbnails: { medium: 'http://wger.de/media/exercise-images/73/image.jpg' },
        is_main: true,
        license: 1,
        license_author: 'Author',
      },
    ],
  })
  const { fetcher } = standardFetcher({ exerciseInfo: incomplete })
  const result = await new WgerExerciseClient(fetcher).enrich('bench-press', 'Press banca', [reference])
  assert.equal(result.status, 'no_content')
  assert.equal(result.content, undefined)
})

test('distinguishes a valid provider reference with no verifiable content', async () => {
  const { fetcher } = standardFetcher({ exerciseInfo: info({ translations: [], images: [] }) })
  const result = await new WgerExerciseClient(fetcher).enrich('back-squat', 'Sentadilla', [reference])
  assert.equal(result.status, 'no_content')
  assert.equal(result.reference.externalId, 73)
  assert.equal(result.content, undefined)
})

test('coalesces concurrent lookups, caches successes for 24 hours, expires them, and caps entries', async () => {
  let now = 1_000
  const { calls, fetcher } = standardFetcher()
  const client = new WgerExerciseClient(fetcher, () => now)
  const [first, second] = await Promise.all([
    client.enrich('bench-press', 'Press banca', [reference]),
    client.enrich('bench-press', 'Press banca', [reference]),
  ])
  assert.equal(first.status, 'available')
  assert.equal(second.status, 'available')
  assert.equal(calls.length, 3)
  await client.enrich('bench-press', 'Press banca', [reference])
  assert.equal(calls.length, 3)

  now += 24 * 60 * 60 * 1000 + 1
  await client.enrich('bench-press', 'Press banca', [reference])
  assert.equal(calls.length, 6)

  const cacheFetcher = async (url) => {
    const parsed = new URL(url)
    if (parsed.pathname.startsWith('/api/v2/exerciseinfo/')) {
      const id = Number(parsed.pathname.split('/').filter(Boolean).at(-1))
      return jsonResponse(info({ id, images: [] }))
    }
    if (parsed.pathname === '/api/v2/language/')
      return jsonResponse({ results: [{ id: 2, short_name: 'en', full_name: 'English' }] })
    return jsonResponse({
      results: [{ id: 1, short_name: 'CC-BY-SA 4', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }],
    })
  }
  const bounded = new WgerExerciseClient(cacheFetcher)
  for (let id = 100; id < 360; id += 1) {
    await bounded.enrich(`exercise-${id}`, `Exercise ${id}`, [{ provider: 'wger', externalId: id }])
  }
  assert.ok(bounded.cache.size <= 256)
})

test('respects provider max-age and no-store cache instructions', async () => {
  let now = 1_000
  const shortLived = standardFetcher({ cacheControl: 'public, max-age=60' })
  const shortClient = new WgerExerciseClient(shortLived.fetcher, () => now)
  await shortClient.enrich('bench-press', 'Press banca', [reference])
  now += 30_000
  await shortClient.enrich('bench-press', 'Press banca', [reference])
  assert.equal(shortLived.calls.length, 3)
  now += 30_001
  await shortClient.enrich('bench-press', 'Press banca', [reference])
  assert.equal(shortLived.calls.length, 4)

  const noStore = standardFetcher({ cacheControl: 'no-store' })
  const noStoreClient = new WgerExerciseClient(noStore.fetcher)
  await noStoreClient.enrich('bench-press', 'Press banca', [reference])
  await noStoreClient.enrich('bench-press', 'Press banca', [reference])
  assert.equal(noStore.calls.filter(({ path }) => path.startsWith('/api/v2/exerciseinfo/')).length, 2)
})

test('honors Retry-After on later lookups without repeatedly contacting wger', async () => {
  let now = 1_000
  const { calls, fetcher } = standardFetcher({ status: 429 })
  const client = new WgerExerciseClient(fetcher, () => now)
  const first = await client.enrich('bench-press', 'Press banca', [reference])
  const second = await client.enrich('bench-press', 'Press banca', [reference])
  assert.equal(first.retryAfterSeconds, 30)
  assert.equal(second.retryAfterSeconds, 30)
  assert.equal(calls.length, 1)
  now += 30_001
  assert.equal(
    (await client.enrich('bench-press', 'Press banca', [reference])).status,
    'temporarily_unavailable',
  )
  assert.equal(calls.length, 2)
})
