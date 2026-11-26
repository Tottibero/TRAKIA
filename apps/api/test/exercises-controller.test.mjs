import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ExercisesController } from '../dist/modules/exercises/exercises.controller.js'

const response = {
  exerciseKey: 'bench-press',
  exerciseName: 'Press banca',
  status: 'reference_missing',
}

test('exercises endpoint resolves enrichment by the catalog exercise key', async () => {
  const calls = []
  const controller = new ExercisesController({
    findByCatalogKey: async (key) => {
      calls.push(key)
      return response
    },
  })
  assert.equal(await controller.getEnrichment({ exerciseKey: 'bench-press' }), response)
  assert.deepEqual(calls, ['bench-press'])
})

test('exercises endpoint validates keys and returns not found for absent catalog exercises', async () => {
  const controller = new ExercisesController({ findByCatalogKey: async () => null })
  await assert.rejects(controller.getEnrichment({ exerciseKey: '../73' }), { status: 400 })
  await assert.rejects(controller.getEnrichment({ exerciseKey: 'unknown' }), { status: 404 })
})
