import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { DataSource } from 'typeorm'
import { getDatabaseConfig } from '../dist/config/database-config.js'
import { CreateExerciseCatalog1794528000000 } from '../dist/database/migrations/1794528000000-CreateExerciseCatalog.js'
import { CreateTrainingPlans1794614400000 } from '../dist/database/migrations/1794614400000-CreateTrainingPlans.js'
import { PrepareTrainingPlanImportReview1794700800000 } from '../dist/database/migrations/1794700800000-PrepareTrainingPlanImportReview.js'
import { AddWorkoutExecutionStart1795046400000 } from '../dist/database/migrations/1795046400000-AddWorkoutExecutionStart.js'
import { AddWorkoutExecutionResults1795132800000 } from '../dist/database/migrations/1795132800000-AddWorkoutExecutionResults.js'
import { AddWorkoutExecutionCloseOperation1795219200000 } from '../dist/database/migrations/1795219200000-AddWorkoutExecutionCloseOperation.js'
import { AddWorkoutExecutionCorrectionOperations1795305600000 } from '../dist/database/migrations/1795305600000-AddWorkoutExecutionCorrectionOperations.js'
import { AllowAccountOwnedWorkoutExecutions1795392000000 } from '../dist/database/migrations/1795392000000-AllowAccountOwnedWorkoutExecutions.js'
import { AddWorkoutExecutionFinalDetails1795478400000 } from '../dist/database/migrations/1795478400000-AddWorkoutExecutionFinalDetails.js'
import { AddWorkoutExecutionActiveTimer1795564800000 } from '../dist/database/migrations/1795564800000-AddWorkoutExecutionActiveTimer.js'
import { AddWorkoutExecutionPauses1795651200000 } from '../dist/database/migrations/1795651200000-AddWorkoutExecutionPauses.js'
import { AddWorkoutExecutionCircuitRounds1795737600000 } from '../dist/database/migrations/1795737600000-AddWorkoutExecutionCircuitRounds.js'
import { AddWorkoutExecutionAmrap1795824000000 } from '../dist/database/migrations/1795824000000-AddWorkoutExecutionAmrap.js'
import { AddWorkoutExecutionWorkStartedAt1795910400000 } from '../dist/database/migrations/1795910400000-AddWorkoutExecutionWorkStartedAt.js'
import { AddWorkoutExecutionExerciseSelections1795996800000 } from '../dist/database/migrations/1795996800000-AddWorkoutExecutionExerciseSelections.js'
import { CreateUsers1794441600000 } from '../dist/database/migrations/1794441600000-CreateUsers.js'
import { ExerciseCatalogService } from '../dist/modules/exercises/exercise-catalog.service.js'
import { Exercise } from '../dist/modules/exercises/exercise.entity.js'
import { ExerciseCatalogKey } from '../dist/modules/exercises/exercise-catalog-key.entity.js'
import {
  WorkoutExecutionOpenExistsError,
  WorkoutExecutionRequestConflictError,
  WorkoutExecutionResultConflictError,
  WorkoutExecutionResultInvalidError,
  WorkoutExecutionSessionNotFoundError,
  WorkoutExecutionStartService,
} from '../dist/modules/workouts/workout-execution-start.service.js'
import { WorkoutExecutionRecord } from '../dist/modules/workouts/workout-execution.entity.js'
import { WorkoutExecutionProtectionService } from '../dist/modules/workouts/workout-execution-protection.service.js'
import { getMadridCivilDate } from '../dist/shared/madrid-civil-date.js'
import { TrainingPlanService } from '../dist/modules/training-plans/training-plan.service.js'
import { getIntegrationDatabaseUrl } from '../../../scripts/integration-database.mjs'

test('account-owned online workout execution persists and recovers a strength set atomically in PostgreSQL', async () => {
  const integrationUrl = getIntegrationDatabaseUrl()
  const integrationEnvironment = {
    ...process.env,
    DATABASE_URL: integrationUrl.toString(),
    DATABASE_SSL: 'false',
  }
  const root = new DataSource(getDatabaseConfig(integrationEnvironment))
  await root.initialize()
  const admin = root.createQueryRunner()
  const schema = `workout_online_test_${process.pid}`
  let dataSource
  try {
    await admin.connect()
    const [{ database }] = await admin.query('SELECT current_database() AS database')
    const authorizedDatabase = decodeURIComponent(getIntegrationDatabaseUrl().pathname.slice(1))
    assert.equal(authorizedDatabase, 'trakia_test')
    assert.equal(database, 'trakia_test', 'integration tests must never touch trakia_dev')
    await admin.query(`CREATE SCHEMA "${schema}"`)
    dataSource = new DataSource({
      ...getDatabaseConfig(integrationEnvironment),
      schema,
      extra: { options: `-c search_path=${schema}` },
    })
    await dataSource.initialize()
    const runner = dataSource.createQueryRunner()
    await runner.connect()
    await new CreateUsers1794441600000().up(runner)
    await new CreateExerciseCatalog1794528000000().up(runner)
    await new CreateTrainingPlans1794614400000().up(runner)
    await new PrepareTrainingPlanImportReview1794700800000().up(runner)
    await new AddWorkoutExecutionStart1795046400000().up(runner)
    await new AddWorkoutExecutionResults1795132800000().up(runner)
    await new AddWorkoutExecutionCloseOperation1795219200000().up(runner)
    await new AddWorkoutExecutionCorrectionOperations1795305600000().up(runner)
    await new AllowAccountOwnedWorkoutExecutions1795392000000().up(runner)
    await new AddWorkoutExecutionFinalDetails1795478400000().up(runner)
    await new AddWorkoutExecutionActiveTimer1795564800000().up(runner)
    await new AddWorkoutExecutionPauses1795651200000().up(runner)
    await new AddWorkoutExecutionCircuitRounds1795737600000().up(runner)
    await new AddWorkoutExecutionAmrap1795824000000().up(runner)
    const [{ id: legacyExecutionId }] = await runner.query(
      `INSERT INTO workout_executions (plan_key, session_key, status, started_at)
       VALUES ('legacy-plan', 'legacy-session', 'completed', '2026-11-10T09:00:00.000Z') RETURNING id`,
    )
    await new AddWorkoutExecutionWorkStartedAt1795910400000().up(runner)
    const [{ started_at: legacyStartedAt, work_started_at: legacyWorkStartedAt }] = await runner.query(
      `SELECT started_at, work_started_at FROM workout_executions WHERE id = $1`,
      [legacyExecutionId],
    )
    assert.equal(legacyWorkStartedAt.toISOString(), legacyStartedAt.toISOString())
    await new AddWorkoutExecutionExerciseSelections1795996800000().up(runner)
    const [{ exercise_selections: legacySelections }] = await runner.query(
      `SELECT exercise_selections FROM workout_executions WHERE id = $1`,
      [legacyExecutionId],
    )
    assert.deepEqual(legacySelections, [])

    const [{ id: userId }] = await runner.query(
      `INSERT INTO users (email, password_hash) VALUES ($1, 'test-hash') RETURNING id`,
      [`online-${randomUUID()}@example.test`],
    )
    const [{ id: otherUserId }] = await runner.query(
      `INSERT INTO users (email, password_hash) VALUES ($1, 'test-hash') RETURNING id`,
      [`online-other-${randomUUID()}@example.test`],
    )
    const [{ id: concurrentUserId }] = await runner.query(
      `INSERT INTO users (email, password_hash) VALUES ($1, 'test-hash') RETURNING id`,
      [`online-race-${randomUUID()}@example.test`],
    )
    const exercises = new ExerciseCatalogService(
      dataSource.getRepository(Exercise),
      dataSource.getRepository(ExerciseCatalogKey),
      dataSource,
    )
    await exercises.createFromDefinition({
      key: 'bench-press',
      name: 'Press banca',
      category: 'strength',
      supportedMetrics: ['reps', 'weight', 'rpe'],
      externalReferences: [
        { provider: 'wger', externalId: 73 },
        { provider: 'youtube', videoUrl: 'https://youtu.be/abcdefghijk' },
      ],
    })
    await exercises.createFromDefinition({
      key: 'plank',
      name: 'Plancha',
      category: 'strength',
      supportedMetrics: ['duration'],
    })
    await exercises.createFromDefinition({
      key: 'incline-press',
      name: 'Press inclinado',
      category: 'strength',
      supportedMetrics: ['reps', 'weight', 'rpe'],
    })
    await exercises.createFromDefinition({
      key: 'interval-burpee',
      name: 'Burpee',
      category: 'cardio',
      supportedMetrics: ['duration'],
    })
    await exercises.createFromDefinition({
      key: 'interval-bike',
      name: 'Air bike',
      category: 'cardio',
      supportedMetrics: ['duration', 'rpe'],
    })
    await exercises.createFromDefinition({
      key: 'interval-walk',
      name: 'Caminar suave',
      category: 'cardio',
      supportedMetrics: ['duration'],
    })
    const plans = new TrainingPlanService(dataSource, exercises)
    const today = getMadridCivilDate(new Date())
    const tomorrowDate = new Date(`${today}T00:00:00.000Z`)
    tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1)
    const savedPlan = await plans.create(`online-${randomUUID()}`, {
      key: 'bench-plan',
      name: 'Press banca',
      startDate: today,
      endDate: tomorrowDate.toISOString().slice(0, 10),
      days: ['monday', 'tuesday', 'wednesday'].map((key) => ({
        type: 'session',
        key,
        date: today,
        blocks: [
          {
            type: 'sets',
            key: 'bench',
            restBetweenSetsSeconds: 60,
            exercises: [
              {
                key: 'bench-press',
                exerciseKey: 'bench-press',
                sets: 3,
                alternatives: [{ key: 'incline', exerciseKey: 'incline-press' }],
              },
            ],
          },
          {
            type: 'intervals',
            key: 'hiit',
            cycles: 1,
            phases: [
              {
                type: 'work',
                key: 'work',
                windowSeconds: 1,
                exercise: {
                  key: 'burpee-appearance',
                  exerciseKey: 'interval-burpee',
                  targets: { duration: 1 },
                  alternatives: [
                    { key: 'bike-work', exerciseKey: 'interval-bike', targetOverrides: { duration: 2 } },
                  ],
                },
              },
              {
                type: 'rest',
                key: 'active-rest',
                windowSeconds: 1,
                exercise: {
                  key: 'walk-appearance',
                  exerciseKey: 'interval-walk',
                  targets: { duration: 1 },
                  alternatives: [
                    { key: 'bike-rest', exerciseKey: 'interval-bike', targetOverrides: { duration: 3 } },
                  ],
                },
              },
              { type: 'rest', key: 'passive-rest', windowSeconds: 1 },
            ],
          },
        ],
      })),
    })
    const sessions = await runner.query(
      `SELECT id, key FROM training_plan_entries WHERE plan_id = $1 ORDER BY key`,
      [savedPlan.id],
    )
    const sessionIds = Object.fromEntries(sessions.map(({ id, key }) => [key, id]))
    const protection = new WorkoutExecutionProtectionService(dataSource)
    const repository = dataSource.getRepository(WorkoutExecutionRecord)
    const enrichment = {
      findForSnapshotExercise: async () => {
        throw new Error('not expected during start')
      },
    }
    const service = new WorkoutExecutionStartService(
      repository,
      dataSource,
      protection,
      plans,
      exercises,
      enrichment,
    )
    const startRequest = {
      requestId: randomUUID(),
      planId: savedPlan.id,
      sessionId: sessionIds.monday,
    }

    const started = await service.start(userId, startRequest)
    assert.equal(started.execution.status, 'in_progress')
    assert.equal(started.execution.workStartedAt, null)
    assert.equal(started.execution.snapshot.session.key, 'monday')
    assert.deepEqual(await service.start(userId, startRequest), started)
    assert.equal(await repository.countBy({ userId }), 1)
    const storedStart = await repository.findOneByOrFail({ id: started.execution.id })
    assert.equal(storedStart.deviceId, null)
    assert.deepEqual(storedStart.snapshot, started.execution.snapshot)
    const confirmedSelection = await service.updateExerciseSelections(userId, started.execution.id, {
      blockKey: 'bench',
      selections: [{ plannedExerciseKey: 'bench-press', exerciseKey: 'bench-press' }],
    })
    assert.deepEqual(confirmedSelection.exerciseSelections, [
      { blockKey: 'bench', plannedExerciseKey: 'bench-press', exerciseKey: 'bench-press' },
    ])
    assert.deepEqual(
      (await repository.findOneByOrFail({ id: started.execution.id })).exerciseSelections,
      confirmedSelection.exerciseSelections,
    )
    assert.deepEqual(storedStart.snapshot.exercises[0].externalReferences, [
      { provider: 'wger', externalId: 73 },
      { provider: 'youtube', videoUrl: 'https://youtu.be/abcdefghijk' },
    ])
    await assert.rejects(
      service.start(userId, { ...startRequest, sessionId: sessionIds.tuesday }),
      WorkoutExecutionRequestConflictError,
    )
    await assert.rejects(
      service.start(userId, { ...startRequest, requestId: randomUUID(), sessionId: sessionIds.tuesday }),
      WorkoutExecutionOpenExistsError,
    )
    const concurrentStarts = await Promise.allSettled(
      ['monday', 'tuesday'].map((key) =>
        service.start(concurrentUserId, {
          requestId: randomUUID(),
          planId: savedPlan.id,
          sessionId: sessionIds[key],
        }),
      ),
    )
    assert.equal(concurrentStarts.filter(({ status }) => status === 'fulfilled').length, 1)
    assert.equal(concurrentStarts.filter(({ status }) => status === 'rejected').length, 1)
    assert.equal(await repository.countBy({ userId: concurrentUserId }), 1)

    const result = {
      type: 'sets',
      id: randomUUID(),
      blockKey: 'bench',
      plannedExerciseKey: 'bench-press',
      unit: { kind: 'planned', setIndex: 1 },
      actualExerciseKey: 'bench-press',
      status: 'performed',
    }
    const timerInput = {
      resultId: result.id,
      blockKey: result.blockKey,
      plannedExerciseKey: result.plannedExerciseKey,
      unit: result.unit,
    }
    await dataSource.query(`CREATE FUNCTION reject_first_work_start() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD.work_started_at IS NULL AND NEW.work_started_at IS NOT NULL THEN
          RAISE EXCEPTION 'forced first work start failure';
        END IF;
        RETURN NEW;
      END;
    $$`)
    await dataSource.query(
      `CREATE TRIGGER reject_first_work_start BEFORE UPDATE ON workout_executions
       FOR EACH ROW EXECUTE FUNCTION reject_first_work_start()`,
    )
    await assert.rejects(
      service.startWorkTimer(userId, started.execution.id, timerInput),
      /forced first work start failure/,
    )
    const failedFirstStart = await repository.findOneByOrFail({ id: started.execution.id })
    assert.equal(failedFirstStart.workStartedAt, null)
    assert.equal(failedFirstStart.activeTimer, null)
    await dataSource.query('DROP TRIGGER reject_first_work_start ON workout_executions')
    await dataSource.query('DROP FUNCTION reject_first_work_start()')

    const workStart = await service.startWorkTimer(userId, started.execution.id, timerInput)
    assert.ok(workStart.workStartedAt)
    assert.equal(workStart.workStartedAt, workStart.activeTimer.startedAt)
    assert.ok(Date.parse(workStart.workStartedAt) >= Date.parse(started.execution.startedAt))
    assert.equal((await service.startWorkTimer(userId, started.execution.id, timerInput)).replayed, true)
    const resultConfirmation = await service.recordResult(userId, started.execution.id, { result })
    assert.equal(resultConfirmation.result.id, result.id)
    assert.ok(resultConfirmation.result.activeSeconds > 0)
    assert.equal(resultConfirmation.replayed, false)
    assert.equal((await service.recordResult(userId, started.execution.id, { result })).replayed, true)
    assert.equal(await repository.countBy({ id: started.execution.id }), 1)
    const [{ persisted }] = await dataSource.query(
      `SELECT results -> 0 AS persisted FROM workout_executions WHERE id = $1`,
      [started.execution.id],
    )
    assert.deepEqual(persisted, resultConfirmation.result)

    await assert.rejects(
      service.recordResult(userId, started.execution.id, {
        result: { ...result, actualMetrics: { weightKg: 40, reps: 11, rpe: 7 } },
      }),
      WorkoutExecutionResultConflictError,
    )
    await assert.rejects(
      service.recordResult(userId, started.execution.id, {
        result: {
          ...result,
          id: randomUUID(),
          actualExerciseKey: 'plank',
          unit: { kind: 'planned', setIndex: 2 },
        },
      }),
      WorkoutExecutionResultInvalidError,
    )
    const recovered = await service.findOpen(userId)
    assert.equal(recovered.state, 'open')
    assert.deepEqual(recovered.execution.execution.results, [resultConfirmation.result])
    assert.deepEqual(recovered.execution.execution.exerciseSelections, confirmedSelection.exerciseSelections)
    assert.equal((await service.findOpen(otherUserId)).state, 'none')
    await assert.rejects(
      service.recordResult(otherUserId, started.execution.id, { result: { ...result, id: randomUUID() } }),
      WorkoutExecutionSessionNotFoundError,
    )

    const intervalExecution = await service.start(otherUserId, {
      requestId: randomUUID(),
      planId: savedPlan.id,
      sessionId: sessionIds.wednesday,
    })
    const intervalSelections = await service.updateExerciseSelections(
      otherUserId,
      intervalExecution.execution.id,
      {
        blockKey: 'hiit',
        selections: [
          { plannedExerciseKey: 'burpee-appearance', exerciseKey: 'interval-bike' },
          { plannedExerciseKey: 'walk-appearance', exerciseKey: 'interval-bike' },
        ],
      },
    )
    assert.equal(intervalSelections.exerciseSelections.length, 2)
    const persistedIntervalSelections = await repository.findOneByOrFail({
      id: intervalExecution.execution.id,
    })
    assert.deepEqual(persistedIntervalSelections.exerciseSelections, intervalSelections.exerciseSelections)
    assert.equal(
      persistedIntervalSelections.snapshot.session.blocks.find(({ key }) => key === 'hiit').phases[0]
        .windowSeconds,
      1,
    )
    await service.transitionInterval(otherUserId, intervalExecution.execution.id, {
      blockKey: 'hiit',
      cycleIndex: 1,
      phaseKey: 'work',
      action: 'start',
    })
    await dataSource.query(
      `UPDATE workout_executions SET active_timer = jsonb_set(active_timer, '{startedAt}', to_jsonb((clock_timestamp() - interval '1.5 seconds')::text)) WHERE id = $1`,
      [intervalExecution.execution.id],
    )
    await service.transitionInterval(otherUserId, intervalExecution.execution.id, {
      blockKey: 'hiit',
      cycleIndex: 1,
      phaseKey: 'work',
      action: 'advance',
    })
    await dataSource.query(
      `UPDATE workout_executions SET active_timer = jsonb_set(active_timer, '{startedAt}', to_jsonb((clock_timestamp() - interval '1.5 seconds')::text)) WHERE id = $1`,
      [intervalExecution.execution.id],
    )
    await service.transitionInterval(otherUserId, intervalExecution.execution.id, {
      blockKey: 'hiit',
      cycleIndex: 1,
      phaseKey: 'active-rest',
      action: 'advance',
    })
    const activeRestTimer = await repository.findOneByOrFail({ id: intervalExecution.execution.id })
    assert.equal(activeRestTimer.activeTimer.phaseKey, 'passive-rest')
    await dataSource.query(
      `UPDATE workout_executions SET active_timer = jsonb_set(active_timer, '{startedAt}', to_jsonb((clock_timestamp() - interval '1.5 seconds')::text)) WHERE id = $1`,
      [intervalExecution.execution.id],
    )
    await service.transitionInterval(otherUserId, intervalExecution.execution.id, {
      blockKey: 'hiit',
      cycleIndex: 1,
      phaseKey: 'passive-rest',
      action: 'advance',
    })
    const recoveredIntervals = await service.findOpen(otherUserId)
    assert.deepEqual(
      recoveredIntervals.execution.execution.results
        .filter(({ type }) => type === 'intervals')
        .map(({ phaseKey, actualExerciseKey }) => [phaseKey, actualExerciseKey]),
      [
        ['work', 'interval-bike'],
        ['active-rest', 'interval-bike'],
      ],
    )
    const activeRestResult = recoveredIntervals.execution.execution.results.find(
      ({ type, phaseKey }) => type === 'intervals' && phaseKey === 'active-rest',
    )
    const savedActiveRestMetrics = await service.recordResultMetrics(
      otherUserId,
      intervalExecution.execution.id,
      activeRestResult.id,
      { actualMetrics: { rpe: 2 } },
    )
    assert.equal(savedActiveRestMetrics.result.actualExerciseKey, 'interval-bike')
    assert.deepEqual(savedActiveRestMetrics.result.actualMetrics, { rpe: 2 })

    const secondStart = concurrentStarts.find(({ status }) => status === 'fulfilled').value
    const secondResult = { ...result, id: randomUUID() }
    await service.startWorkTimer(concurrentUserId, secondStart.execution.id, {
      resultId: secondResult.id,
      blockKey: 'bench',
      plannedExerciseKey: 'bench-press',
      unit: { kind: 'planned', setIndex: 1 },
    })
    await dataSource.query(`CREATE FUNCTION reject_workout_result() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF jsonb_array_length(NEW.results) > jsonb_array_length(OLD.results) THEN
          RAISE EXCEPTION 'forced result write failure';
        END IF;
        RETURN NEW;
      END;
    $$`)
    await dataSource.query(
      `CREATE TRIGGER reject_workout_result BEFORE UPDATE ON workout_executions
       FOR EACH ROW EXECUTE FUNCTION reject_workout_result()`,
    )
    await assert.rejects(
      service.recordResult(concurrentUserId, secondStart.execution.id, {
        result: secondResult,
      }),
      /forced result write failure/,
    )
    assert.deepEqual((await service.findOpen(concurrentUserId)).execution.execution.results, [])
    await dataSource.query('DROP TRIGGER reject_workout_result ON workout_executions')
    await dataSource.query('DROP FUNCTION reject_workout_result()')
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy()
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    await admin.release()
    await root.destroy()
  }
})
