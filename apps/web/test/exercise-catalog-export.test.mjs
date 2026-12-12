import assert from 'node:assert/strict'
import test from 'node:test'
import { ExerciseDefinitionSchema } from '@trakia/contracts'
import { loadPublicExerciseCatalog } from '../src/features/training-plan-imports/api/exerciseCatalogResponse.ts'
import {
  createExerciseCatalogDocument,
  downloadExerciseCatalog,
  EXERCISE_CATALOG_FILE_NAME,
} from '../src/features/training-plan-imports/exercise-catalog-export.ts'

const definitions = [
  {
    key: 'barbell-row',
    name: 'Remo con barra',
    category: 'strength',
    supportedMetrics: ['reps', 'weight', 'rpe'],
    description: 'Remo inclinado con barra.',
    externalReferences: [{ provider: 'youtube', videoUrl: 'https://youtu.be/abcdefghijk' }],
  },
  {
    key: 'row-alias',
    name: 'Remo con barra',
    category: 'strength',
    supportedMetrics: ['reps', 'weight', 'rpe'],
  },
]

test('creates the versioned catalog envelope and preserves every definition', () => {
  const document = createExerciseCatalogDocument(definitions)

  assert.deepEqual(document, {
    format: 'trakia.exercise-catalog',
    version: 1,
    exercises: definitions,
  })
  assert.equal(document.exercises.length, 2)
  assert.equal(document.exercises[0].externalReferences[0].provider, 'youtube')
  assert.equal(document.exercises[1].key, 'row-alias')
  assert.equal('id' in document.exercises[0], false)
  assert.equal('userId' in document.exercises[0], false)
  document.exercises.forEach((definition) => ExerciseDefinitionSchema.parse(definition))
})

test('downloads JSON with the expected filename and revokes its object URL', () => {
  let downloadedBlob
  let downloadedLink
  let revokedUrl
  class BlobMock {
    constructor(parts, options) {
      this.parts = parts
      this.options = options
    }
  }
  const environment = {
    Blob: BlobMock,
    URL: {
      createObjectURL(blob) {
        assert.ok(blob instanceof BlobMock)
        downloadedBlob = blob
        return 'blob:catalog'
      },
      revokeObjectURL(url) {
        revokedUrl = url
      },
    },
    document: {
      body: {
        append(link) {
          downloadedLink = link
        },
      },
      createElement(tag) {
        assert.equal(tag, 'a')
        return {
          style: {},
          click() {
            this.clicked = true
          },
          remove() {
            this.removed = true
          },
        }
      },
    },
    setTimeout(callback, delay) {
      assert.equal(delay, 1000)
      callback()
    },
  }

  downloadExerciseCatalog(definitions, environment)

  assert.equal(downloadedBlob.options.type, 'application/json;charset=utf-8')
  assert.equal(downloadedLink.download, EXERCISE_CATALOG_FILE_NAME)
  assert.equal(downloadedLink.href, 'blob:catalog')
  assert.equal(downloadedLink.clicked, true)
  assert.equal(downloadedLink.removed, true)
  assert.equal(revokedUrl, 'blob:catalog')
  assert.deepEqual(JSON.parse(downloadedBlob.parts[0]), {
    format: 'trakia.exercise-catalog',
    version: 1,
    exercises: definitions,
  })
})

test('loads and validates the public catalog from the existing endpoint', async () => {
  let requestPath
  const result = await loadPublicExerciseCatalog(async (path) => {
    requestPath = path
    return definitions
  })

  assert.deepEqual(result, definitions)
  assert.equal(requestPath, '/exercises/keys')
})

test('rejects malformed or persistence-shaped catalog responses', async () => {
  for (const payload of [
    { exercises: definitions },
    [{ ...definitions[0], id: '00000000-0000-4000-8000-000000000001' }],
  ]) {
    await assert.rejects(loadPublicExerciseCatalog(async () => payload))
  }
})

test('accepts a valid empty catalog', async () => {
  assert.deepEqual(await loadPublicExerciseCatalog(async () => []), [])
})

test('propagates endpoint failures for the interface to report', async () => {
  await assert.rejects(
    loadPublicExerciseCatalog(async () => {
      throw new Error('network failure')
    }),
    /network failure/,
  )
})
