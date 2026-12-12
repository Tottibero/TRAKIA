import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { TypeOrmModule } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { ExerciseDefinitionSchema } from '@trakia/contracts'
import { getDatabaseConfig } from '../dist/config/database-config.js'
import { AuthModule } from '../dist/modules/auth/auth.module.js'
import { ExercisesModule } from '../dist/modules/exercises/exercises.module.js'
import { ExerciseCatalogService } from '../dist/modules/exercises/exercise-catalog.service.js'
import {
  getIntegrationDatabaseUrl,
  getIntegrationProcessEnvironment,
} from '../../../scripts/integration-database.mjs'

const jwtSecret = 'integration-test-secret-at-least-thirty-two-bytes'
const env = getIntegrationProcessEnvironment()
assert.equal(decodeURIComponent(getIntegrationDatabaseUrl().pathname.slice(1)), 'trakia_test')
process.env.JWT_SECRET = jwtSecret

let root
let admin
let dataSource
let app
let schema

test('GET /api/exercises/keys is public and returns complete unique sorted exercise definitions', async (context) => {
  context.after(async () => {
    if (app) await app.close()
    if (dataSource?.isInitialized) await dataSource.destroy()
    if (admin) {
      try {
        if (schema) await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
      } finally {
        await admin.release()
      }
    }
    if (root?.isInitialized) await root.destroy()
  })

  root = new DataSource(getDatabaseConfig(env))
  await root.initialize()
  admin = root.createQueryRunner()
  await admin.connect()
  schema = `exercise_keys_${process.pid}_${randomUUID().replaceAll('-', '')}`
  await admin.query(`CREATE SCHEMA "${schema}"`)

  const config = {
    ...getDatabaseConfig(env),
    schema,
    extra: { options: `-c search_path=${schema}` },
  }
  dataSource = new DataSource(config)
  await dataSource.initialize()
  await dataSource.runMigrations()

  class ExerciseKeysHttpTestModule {}
  Module({
    imports: [TypeOrmModule.forRoot({ ...config, autoLoadEntities: true }), AuthModule, ExercisesModule],
  })(ExerciseKeysHttpTestModule)

  app = await NestFactory.create(ExerciseKeysHttpTestModule, { logger: false })
  app.setGlobalPrefix('api')
  await app.listen(0, '127.0.0.1')

  const endpoint = `http://127.0.0.1:${app.getHttpServer().address().port}/api/exercises/keys`
  const catalog = app.get(ExerciseCatalogService)

  await context.test('an empty catalog returns an unauthenticated empty array', async () => {
    const response = await fetch(endpoint)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), [])
  })

  await context.test(
    'definitions are sorted, unique, schema-valid, and expose no persistence fields',
    async () => {
      const zeta = await catalog.createFromDefinition({
        key: 'zeta-squat',
        name: 'Sentadilla',
        category: 'strength',
        supportedMetrics: ['reps', 'weight'],
      })
      await catalog.assignKey(zeta.exercise.id, 'beta-squat')
      await catalog.createFromDefinition({
        key: 'alpha-squat',
        name: 'Sentadilla frontal',
        description: 'Sentadilla con barra y pausa.',
        category: 'strength',
        supportedMetrics: ['reps', 'weight', 'rpe'],
        externalReferences: [{ provider: 'wger', externalId: 73 }],
      })

      const response = await fetch(endpoint)
      assert.equal(response.status, 200)
      const result = await response.json()
      assert.deepEqual(result, [
        {
          key: 'alpha-squat',
          name: 'Sentadilla frontal',
          category: 'strength',
          supportedMetrics: ['reps', 'weight', 'rpe'],
          description: 'Sentadilla con barra y pausa.',
          externalReferences: [{ provider: 'wger', externalId: 73 }],
        },
        { key: 'beta-squat', name: 'Sentadilla', category: 'strength', supportedMetrics: ['reps', 'weight'] },
        { key: 'zeta-squat', name: 'Sentadilla', category: 'strength', supportedMetrics: ['reps', 'weight'] },
      ])
      for (const definition of result)
        assert.equal(ExerciseDefinitionSchema.safeParse(definition).success, true)
      assert.deepEqual(
        [...new Set(result.map(({ key }) => key))],
        result.map(({ key }) => key),
      )
      assert.deepEqual(Object.keys(result[0]).sort(), [
        'category',
        'description',
        'externalReferences',
        'key',
        'name',
        'supportedMetrics',
      ])
      assert.deepEqual(Object.keys(result[1]).sort(), ['category', 'key', 'name', 'supportedMetrics'])
    },
  )
})
