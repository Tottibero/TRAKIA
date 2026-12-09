import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import {
  createOnlineAmrapFlow,
  onlineAmrapExecutionLocation,
} from '../src/features/workout-execution/online-amrap-flow.ts'
import {
  actualAmrapMetricsFromDraft,
  getAmrapMetricFields,
  initializeAmrapMetricDrafts,
  saveAmrapMetricDrafts,
} from '../src/features/workout-execution/amrap-result-review.js'

const executionId = 'e48c2712-a858-4aa2-a115-617518b22dd5'

test('planned targets stay review context and do not create confirmed exercise results', () => {
  const fields = getAmrapMetricFields(['reps', 'weight', 'rpe'], { reps: 10, weight: 20, rpe: 8 })
  const testFlow = harness({})

  assert.deepEqual(
    fields.map(({ target }) => target),
    [10, 20, 8],
  )
  assert.equal(testFlow.flow.execution.value, null)
  assert.equal(testFlow.writes.length, 0)
})

test('AMRAP metric drafts start from targets and saved values without writing actual metrics', () => {
  const fields = getAmrapMetricFields(['reps', 'weight'], { reps: 12, weight: 40 })
  const rows = [
    {
      rowKey: 'amrap:1:row',
      fields,
      result: { status: 'performed', actualMetrics: undefined },
    },
    {
      rowKey: 'amrap:2:row',
      fields,
      result: { status: 'performed', actualMetrics: { weightKg: 35 } },
    },
  ]
  const drafts = {}

  initializeAmrapMetricDrafts(rows, drafts)

  assert.deepEqual(drafts, {
    'amrap:1:row': { reps: '12', weightKg: '40' },
    'amrap:2:row': { reps: '12', weightKg: '35' },
  })
  assert.equal(rows[0].result.actualMetrics, undefined)
  assert.deepEqual(actualAmrapMetricsFromDraft(drafts['amrap:1:row'], fields), {
    reps: 12,
    weightKg: 40,
  })
  assert.throws(() => actualAmrapMetricsFromDraft({ reps: '12.5' }, fields), /repeticiones/)
})

test('one AMRAP metric submission saves all edited rounds and retries only unsaved rows', async () => {
  const fields = getAmrapMetricFields(['reps', 'weight'], { reps: 12, weight: 40 })
  const rows = [1, 2].map((roundIndex) => ({
    rowKey: `amrap:${roundIndex}:row`,
    roundIndex,
    fields,
    appearance: { key: 'row' },
    exercise: { key: 'movement-row' },
    result: {
      type: 'circuit',
      id: `result-${roundIndex}`,
      blockKey: 'amrap',
      plannedExerciseKey: 'row',
      actualExerciseKey: 'movement-row',
      round: { kind: 'amrap', roundIndex },
      status: 'performed',
    },
  }))
  const drafts = {}
  initializeAmrapMetricDrafts(rows, drafts)
  drafts['amrap:1:row'].weightKg = '42.5'
  const calls = []
  let shouldFailSecond = true

  const save = () =>
    saveAmrapMetricDrafts({
      rows,
      drafts,
      saveResult: async (row, actualMetrics) => {
        calls.push({ id: row.result.id, actualMetrics })
        if (row.rowKey === 'amrap:2:row' && shouldFailSecond) {
          shouldFailSecond = false
          throw new Error('network')
        }
        return { result: { ...row.result, actualMetrics } }
      },
      onResult: (result, row) => {
        row.result = result
        drafts[row.rowKey] = {
          reps: String(result.actualMetrics?.reps ?? ''),
          weightKg: String(result.actualMetrics?.weightKg ?? ''),
        }
      },
    })

  const first = await save()
  assert.equal(first.savedCount, 1)
  assert.equal(first.failedRows.length, 1)
  assert.deepEqual(calls, [
    { id: 'result-1', actualMetrics: { reps: 12, weightKg: 42.5 } },
    { id: 'result-2', actualMetrics: { reps: 12, weightKg: 40 } },
  ])

  const retry = await save()
  assert.equal(retry.savedCount, 1)
  assert.equal(retry.failedRows.length, 0)
  assert.deepEqual(calls.at(-1), { id: 'result-2', actualMetrics: { reps: 12, weightKg: 40 } })
  assert.equal(calls.length, 3)
})

function execution({
  count = 3,
  maxDurationSeconds = 60,
  amrap,
  results = [],
  status = 'in_progress',
  pauses = [],
} = {}) {
  const exercises = Array.from({ length: count }, (_, index) => ({
    key: `exercise-${index + 1}`,
    exerciseKey: `movement-${index + 1}`,
    targets: { reps: 8 + index },
  }))
  return {
    id: executionId,
    planKey: 'plan',
    sessionKey: 'day',
    snapshot: {
      session: {
        type: 'session',
        key: 'day',
        date: '2026-11-16',
        blocks: [{ type: 'circuit', key: 'amrap-block', mode: 'amrap', maxDurationSeconds, exercises }],
      },
      exercises: exercises.map((item, index) => ({
        key: item.exerciseKey,
        name: `Movimiento ${index + 1}`,
        category: 'strength',
        supportedMetrics: ['reps', 'rpe'],
      })),
    },
    status,
    startedAt: new Date(Date.now() - 60_000).toISOString(),
    pauses,
    ...(amrap ? { amrap } : {}),
    results,
    corrections: [],
  }
}

function harness({ initial, onTransition, overrides = {}, count = 3 } = {}) {
  let stored = initial ?? execution({ count })
  const writes = []
  let transitionCalls = 0
  const dependencies = {
    getOpen: async () => ({ state: 'open', execution: { requestId: randomUUID(), execution: stored } }),
    transition: async (_id, input) => {
      transitionCalls += 1
      writes.push(['transition', input])
      if (onTransition) return onTransition(input, stored, (value) => (stored = value))
      if (input.action === 'start')
        stored = {
          ...stored,
          amrap: { blockKey: input.blockKey, startedAt: new Date().toISOString(), rounds: [] },
        }
      if (input.action === 'completeRound') {
        const finishedAt = new Date().toISOString()
        stored = {
          ...stored,
          amrap: {
            ...stored.amrap,
            rounds: [...stored.amrap.rounds, { roundIndex: input.roundIndex, finishedAt }],
          },
          results: [
            ...stored.results,
            ...stored.snapshot.session.blocks[0].exercises.map((appearance) => ({
              type: 'circuit',
              id: randomUUID(),
              blockKey: input.blockKey,
              plannedExerciseKey: appearance.key,
              actualExerciseKey: appearance.exerciseKey,
              round: { kind: 'amrap', roundIndex: input.roundIndex },
              status: 'performed',
            })),
          ],
        }
      }
      if (input.action === 'saveFinalRound') {
        const block = stored.snapshot.session.blocks[0]
        const selectedExerciseKey = (appearanceKey) =>
          stored.exerciseSelections?.find(
            ({ blockKey, plannedExerciseKey }) =>
              blockKey === input.blockKey && plannedExerciseKey === appearanceKey,
          )?.exerciseKey ?? block.exercises.find(({ key }) => key === appearanceKey).exerciseKey
        const newResults = input.performedExerciseKeys.flatMap((appearanceKey) => {
          const exists = stored.results.some(
            (result) =>
              result.type === 'circuit' &&
              result.blockKey === input.blockKey &&
              result.plannedExerciseKey === appearanceKey &&
              result.round.kind === 'amrap' &&
              result.round.roundIndex === input.roundIndex,
          )
          return exists
            ? []
            : [
                {
                  type: 'circuit',
                  id: randomUUID(),
                  blockKey: input.blockKey,
                  plannedExerciseKey: appearanceKey,
                  actualExerciseKey: selectedExerciseKey(appearanceKey),
                  round: { kind: 'amrap', roundIndex: input.roundIndex },
                  status: 'performed',
                },
              ]
        })
        const alreadyComplete = stored.amrap.rounds.some(({ roundIndex }) => roundIndex === input.roundIndex)
        const addsCompleteRound =
          input.performedExerciseKeys.length === block.exercises.length && !alreadyComplete
        stored = {
          ...stored,
          results: [...stored.results, ...newResults],
          amrap: addsCompleteRound
            ? {
                ...stored.amrap,
                rounds: [
                  ...stored.amrap.rounds,
                  { roundIndex: input.roundIndex, finishedAt: stored.amrap.finishedAt },
                ],
              }
            : stored.amrap,
        }
      }
      if (input.action === 'finish')
        stored = {
          ...stored,
          amrap: {
            ...stored.amrap,
            finishedAt: new Date().toISOString(),
            finishReason: 'early',
            activeSeconds: 12,
          },
        }
      return { execution: stored, replayed: false }
    },
    updateExerciseSelections: async (_id, input) => {
      const byAppearance = new Map(
        (stored.exerciseSelections ?? []).map((selection) => [
          `${selection.blockKey}:${selection.plannedExerciseKey}`,
          selection,
        ]),
      )
      for (const selection of input.selections)
        byAppearance.set(`${input.blockKey}:${selection.plannedExerciseKey}`, {
          blockKey: input.blockKey,
          ...selection,
        })
      stored = { ...stored, exerciseSelections: [...byAppearance.values()] }
      writes.push(['selection', input])
      return {
        executionId: stored.id,
        blockKey: input.blockKey,
        exerciseSelections: stored.exerciseSelections,
      }
    },
    pause: async () => {
      const pause = { startedAt: new Date().toISOString() }
      stored = { ...stored, status: 'paused', pauses: [...stored.pauses, pause] }
      return { execution: stored, replayed: false }
    },
    resume: async () => {
      const last = stored.pauses.length - 1
      stored = {
        ...stored,
        status: 'in_progress',
        pauses: stored.pauses.map((pause, index) =>
          index === last ? { ...pause, finishedAt: new Date().toISOString() } : pause,
        ),
      }
      return { execution: stored, replayed: false }
    },
    close: async () => {
      stored = { ...stored, status: 'completed', finishedAt: new Date().toISOString() }
      return { result: 'closed', execution: stored }
    },
    ...overrides,
  }
  const flow = createOnlineAmrapFlow(executionId, dependencies)
  flow.setOnline(true)
  return {
    flow,
    dependencies,
    writes,
    get stored() {
      return stored
    },
    setStored(value) {
      stored = value
    },
    get transitionCalls() {
      return transitionCalls
    },
  }
}

test('routes an AMRAP to the online AMRAP runner', () => {
  assert.deepEqual(onlineAmrapExecutionLocation(executionId), {
    name: 'workout-execution',
    params: { executionId },
    query: { flow: 'online-amrap' },
  })
})

test('starts once and exposes every planned exercise with its target', async () => {
  const testFlow = harness({ count: 5 })
  await testFlow.flow.recover()
  assert.equal(testFlow.flow.entries.value.length, 5)
  assert.deepEqual(
    testFlow.flow.entries.value.map(({ exercise }) => exercise.name),
    ['Movimiento 1', 'Movimiento 2', 'Movimiento 3', 'Movimiento 4', 'Movimiento 5'],
  )
  assert.deepEqual(testFlow.flow.entries.value[0].targets, { reps: 8 })
  await testFlow.flow.start()
  await testFlow.flow.start()
  assert.equal(testFlow.transitionCalls, 1)
  assert.ok(testFlow.flow.amrap.value.startedAt)
  assert.equal(testFlow.flow.isRunning.value, true)
  assert.match(testFlow.flow.timerDisplay.value, /^\d{2}:\d{2}$/)
})

test('uses objectives specific to each AMRAP round in the active flow', async () => {
  const planned = execution({ count: 1 })
  planned.snapshot.session.blocks[0].exercises[0].overridesByRound = [
    { index: 1, targetOverrides: { reps: 14 } },
    { index: 2, targetOverrides: { reps: 11 } },
  ]
  const testFlow = harness({ initial: planned, count: 1 })
  await testFlow.flow.recover()
  assert.deepEqual(testFlow.flow.entries.value[0].targets, { reps: 14 })

  await testFlow.flow.start()
  await testFlow.flow.completeRound()
  assert.deepEqual(testFlow.flow.entries.value[0].targets, { reps: 11 })
})

test('AMRAP with alternatives waits for joint server confirmation before starting', async () => {
  const planned = execution({ count: 2 })
  const appearance = planned.snapshot.session.blocks[0].exercises[0]
  appearance.alternatives = [{ key: 'scaled', exerciseKey: 'scaled-movement', targetOverrides: { reps: 12 } }]
  planned.snapshot.exercises.push({
    key: 'scaled-movement',
    name: 'Movimiento adaptado',
    category: 'strength',
    supportedMetrics: ['reps'],
  })
  const testFlow = harness({ initial: planned, count: 2 })
  await testFlow.flow.recover()
  assert.equal(testFlow.flow.needsInitialSelection.value, true)
  assert.equal(testFlow.flow.canStart.value, false)
  assert.equal(testFlow.flow.entries.value[0].exercise.name, 'Movimiento 1')
  assert.equal(
    testFlow.writes.some(([kind]) => kind === 'transition'),
    false,
  )

  await testFlow.flow.confirmSelections([
    { plannedExerciseKey: 'exercise-1', exerciseKey: 'scaled-movement' },
    { plannedExerciseKey: 'exercise-2', exerciseKey: 'movement-2' },
  ])
  assert.equal(testFlow.flow.needsInitialSelection.value, false)
  assert.equal(testFlow.flow.canStart.value, true)
  assert.equal(testFlow.flow.entries.value[0].exercise.name, 'Movimiento adaptado')
  assert.deepEqual(testFlow.flow.entries.value[0].targets, { reps: 12 })
  assert.deepEqual(
    testFlow.writes.map(([kind]) => kind),
    ['selection'],
  )

  await testFlow.flow.start()
  assert.deepEqual(
    testFlow.writes.map(([kind]) => kind),
    ['selection', 'transition'],
  )
})

test('AMRAP selection recovery skips the panel and a failed confirmation never starts the timer', async () => {
  const planned = execution({ count: 2 })
  planned.snapshot.session.blocks[0].exercises[0].alternatives = [
    { key: 'scaled', exerciseKey: 'scaled-movement', targetOverrides: { reps: 12 } },
  ]
  planned.snapshot.exercises.push({
    key: 'scaled-movement',
    name: 'Movimiento adaptado',
    category: 'strength',
    supportedMetrics: ['reps'],
  })
  planned.exerciseSelections = [
    { blockKey: 'amrap-block', plannedExerciseKey: 'exercise-1', exerciseKey: 'scaled-movement' },
    { blockKey: 'amrap-block', plannedExerciseKey: 'exercise-2', exerciseKey: 'movement-2' },
  ]
  const recovered = harness({ initial: planned, count: 2 })
  await recovered.flow.recover()
  assert.equal(recovered.flow.needsInitialSelection.value, false)
  assert.equal(recovered.flow.canStart.value, true)
  assert.equal(recovered.flow.entries.value[0].exercise.name, 'Movimiento adaptado')

  const pending = { ...planned, exerciseSelections: undefined }
  const failed = harness({
    initial: pending,
    count: 2,
    overrides: {
      updateExerciseSelections: async () => {
        throw new Error('HTTP 503')
      },
    },
  })
  await failed.flow.recover()
  const confirmed = await failed.flow.confirmSelections([
    { plannedExerciseKey: 'exercise-1', exerciseKey: 'scaled-movement' },
    { plannedExerciseKey: 'exercise-2', exerciseKey: 'movement-2' },
  ])
  await failed.flow.start()
  assert.equal(confirmed, false)
  assert.equal(failed.flow.canStart.value, false)
  assert.match(failed.flow.selectionError.value, /No se confirmaron/)
  assert.equal(
    failed.writes.some(([kind]) => kind === 'transition'),
    false,
  )
})

test('records every exercise in consecutive confirmed rounds and preserves the global timer', async () => {
  const testFlow = harness()
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.completeRound()
  await testFlow.flow.completeRound()
  assert.equal(testFlow.flow.amrap.value.rounds.length, 2)
  assert.equal(new Set(testFlow.flow.amrap.value.rounds.map(({ roundIndex }) => roundIndex)).size, 2)
  assert.ok(testFlow.flow.amrap.value.rounds.every(({ finishedAt }) => Date.parse(finishedAt) > 0))
  assert.equal(testFlow.flow.execution.value.results.length, 6)
  assert.equal(
    new Set(
      testFlow.flow.execution.value.results.map(
        ({ plannedExerciseKey, round }) => `${round.roundIndex}:${plannedExerciseKey}`,
      ),
    ).size,
    6,
  )
  assert.ok(testFlow.flow.activeSeconds.value >= 0 && testFlow.flow.activeSeconds.value < 60)
})

test('a failed HTTP round confirmation keeps the last server state and retry uses the same identity', async () => {
  let shouldFail = true
  const testFlow = harness({
    onTransition: async (input, stored, setStored) => {
      if (input.action === 'start') {
        const state = {
          ...stored,
          amrap: { blockKey: input.blockKey, startedAt: new Date().toISOString(), rounds: [] },
        }
        setStored(state)
        return { execution: state, replayed: false }
      }
      if (input.action === 'completeRound' && shouldFail) {
        shouldFail = false
        throw new Error('HTTP 500')
      }
      const state = {
        ...stored,
        amrap: {
          ...stored.amrap,
          rounds: [
            ...stored.amrap.rounds,
            { roundIndex: input.roundIndex, finishedAt: new Date().toISOString() },
          ],
        },
      }
      setStored(state)
      return { execution: state, replayed: false }
    },
  })
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.completeRound()
  assert.equal(testFlow.flow.amrap.value.rounds.length, 0)
  await testFlow.flow.completeRound()
  assert.deepEqual(
    testFlow.writes
      .filter(([kind, input]) => kind === 'transition' && input.action === 'completeRound')
      .map(([, input]) => input.roundIndex),
    [1, 1],
  )
})

test('a time limit during an unconfirmed round reconciles to the final phase without counting it', async () => {
  const testFlow = harness({
    onTransition: async (input, stored, setStored) => {
      if (input.action === 'start') {
        const running = {
          ...stored,
          amrap: { blockKey: input.blockKey, startedAt: new Date().toISOString(), rounds: [] },
        }
        setStored(running)
        return { execution: running, replayed: false }
      }
      const expired = {
        ...stored,
        amrap: {
          ...stored.amrap,
          finishedAt: new Date().toISOString(),
          finishReason: 'time_limit',
          activeSeconds: 60,
        },
      }
      setStored(expired)
      throw new Error('The server finished the AMRAP before confirming the pending round')
    },
  })
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.completeRound()
  assert.equal(testFlow.flow.isFinished.value, true)
  assert.equal(testFlow.flow.amrap.value.rounds.length, 0)
  assert.equal(testFlow.flow.pendingRoundIndex.value, null)
  assert.match(testFlow.flow.roundError.value, /antes de confirmar esa ronda/)
})

test('pause and resume use confirmed server state and preserve elapsed time', async () => {
  const testFlow = harness()
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.pause()
  assert.equal(testFlow.flow.isPaused.value, true)
  const elapsedAtPause = testFlow.flow.activeSeconds.value
  await testFlow.flow.resume()
  assert.equal(testFlow.flow.isPaused.value, false)
  assert.ok(testFlow.flow.activeSeconds.value >= elapsedAtPause)
})

test('recovers a paused AMRAP and a server-expired AMRAP without browser time authority', async () => {
  const paused = harness({
    initial: execution({
      status: 'paused',
      pauses: [{ startedAt: new Date().toISOString() }],
      amrap: {
        blockKey: 'amrap-block',
        startedAt: new Date(Date.now() - 30_000).toISOString(),
        rounds: [{ roundIndex: 1, finishedAt: new Date(Date.now() - 20_000).toISOString() }],
      },
    }),
  })
  await paused.flow.recover()
  assert.equal(paused.flow.isPaused.value, true)
  assert.equal(paused.flow.amrap.value.rounds.length, 1)
  assert.match(paused.flow.timerDisplay.value, /^00:\d{2}$/)
  assert.notEqual(paused.flow.timerDisplay.value, '01:00')

  const expired = harness({
    initial: execution({
      amrap: {
        blockKey: 'amrap-block',
        startedAt: new Date(Date.now() - 60_000).toISOString(),
        rounds: [{ roundIndex: 1, finishedAt: new Date(Date.now() - 30_000).toISOString() }],
        finishedAt: new Date(Date.now() - 1_000).toISOString(),
        finishReason: 'time_limit',
        activeSeconds: 60,
      },
    }),
  })
  await expired.flow.recover()
  assert.equal(expired.flow.isFinished.value, true)
  assert.equal(expired.flow.isExpired.value, true)
  assert.equal(expired.flow.remainingSeconds.value, 0)
})

test('finishes early distinctly, records a partial subset without invented metrics, and allows optional metrics to remain empty', async () => {
  const planned = execution({ count: 3 })
  planned.snapshot.session.blocks[0].exercises[1].alternatives = [
    { key: 'scaled', exerciseKey: 'scaled-movement', targetOverrides: { reps: 12 } },
  ]
  planned.snapshot.exercises.push({
    key: 'scaled-movement',
    name: 'Movimiento adaptado',
    category: 'strength',
    supportedMetrics: ['reps'],
  })
  planned.exerciseSelections = planned.snapshot.session.blocks[0].exercises.map((appearance) => ({
    blockKey: 'amrap-block',
    plannedExerciseKey: appearance.key,
    exerciseKey: appearance.key === 'exercise-2' ? 'scaled-movement' : appearance.exerciseKey,
  }))
  const testFlow = harness({ initial: planned, count: 3 })
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.completeRound()
  await testFlow.flow.finish()
  assert.equal(testFlow.flow.isEarlyFinish.value, true)
  assert.equal(testFlow.flow.isExpired.value, false)
  assert.equal(await testFlow.flow.saveFinalRound([]), true)
  assert.equal(testFlow.flow.execution.value.results.length, 3)
  assert.equal(await testFlow.flow.saveFinalRound(['exercise-2']), true)
  const partialResult = testFlow.flow.execution.value.results.at(-1)
  assert.equal(partialResult.actualExerciseKey, 'scaled-movement')
  assert.equal(partialResult.actualMetrics, undefined)
  assert.equal(partialResult.round.roundIndex, 2)
  assert.equal(testFlow.flow.amrap.value.rounds.length, 1)
  testFlow.flow.updateResult({ ...partialResult, actualMetrics: { reps: 7 } })
  assert.deepEqual(testFlow.flow.execution.value.results.at(-1).actualMetrics, { reps: 7 })
  assert.equal(testFlow.flow.canFinalize.value, true)
  assert.equal(await testFlow.flow.finalize([]), true)
  assert.equal(testFlow.flow.execution.value.results.length, 4)
  assert.equal(testFlow.flow.canClose.value, true)
  assert.equal(testFlow.flow.isClosed.value, true)
})

test('an AMRAP can close without recording a partial round', async () => {
  const testFlow = harness()
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.finish()
  assert.equal(testFlow.flow.isFinished.value, true)
  assert.equal(testFlow.flow.execution.value.results.length, 0)
  assert.equal(testFlow.flow.canFinalize.value, true)
  assert.equal(await testFlow.flow.finalize([]), true)
  assert.equal(testFlow.flow.canClose.value, true)
  assert.equal(testFlow.flow.isClosed.value, true)
  assert.equal(
    testFlow.writes.some(([, input]) => input?.action === 'saveFinalRound'),
    false,
  )
})

test('finalization retries after a close failure without duplicating a saved partial round', async () => {
  let shouldFailClose = true
  let testFlow
  testFlow = harness({
    overrides: {
      close: async () => {
        if (shouldFailClose) {
          shouldFailClose = false
          testFlow.setStored({
            ...testFlow.stored,
            status: 'completed',
            finishedAt: new Date().toISOString(),
          })
          throw new Error('HTTP 503')
        }
        const closed = { ...testFlow.stored, status: 'completed', finishedAt: new Date().toISOString() }
        testFlow.setStored(closed)
        return { result: 'closed', execution: closed }
      },
    },
  })
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.finish()
  assert.equal(await testFlow.flow.finalize(['exercise-1']), false)
  assert.equal(testFlow.flow.execution.value.results.length, 1)
  const savedRoundOperations = testFlow.writes.filter(
    ([, input]) => input?.action === 'saveFinalRound',
  ).length
  assert.equal(await testFlow.flow.finalize(['exercise-1']), true)
  assert.equal(
    testFlow.writes.filter(([, input]) => input?.action === 'saveFinalRound').length,
    savedRoundOperations,
  )
  assert.equal(testFlow.flow.execution.value.results.length, 1)
  assert.equal(testFlow.flow.isClosed.value, true)
})

test('a failed final-round save can be retried safely and does not close before persistence', async () => {
  const testFlow = harness()
  const transition = testFlow.dependencies.transition
  let shouldFailSave = true
  testFlow.dependencies.transition = async (id, input) => {
    if (input.action === 'saveFinalRound' && shouldFailSave) {
      shouldFailSave = false
      throw new Error('HTTP 503')
    }
    return transition(id, input)
  }
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.finish()

  assert.equal(await testFlow.flow.finalize(['exercise-2']), false)
  assert.equal(testFlow.flow.execution.value.results.length, 0)
  assert.equal(testFlow.flow.isClosed.value, false)
  assert.equal(await testFlow.flow.finalize(['exercise-2']), true)
  assert.equal(testFlow.flow.execution.value.results.length, 1)
  assert.equal(testFlow.flow.execution.value.results[0].actualMetrics, undefined)
  assert.equal(testFlow.flow.isClosed.value, true)
})

test('all final-round exercises add one complete round; reloading preserves its server-confirmed count', async () => {
  const testFlow = harness()
  await testFlow.flow.recover()
  await testFlow.flow.start()
  await testFlow.flow.finish()
  assert.equal(await testFlow.flow.finalize(['exercise-1', 'exercise-2', 'exercise-3']), true)
  assert.equal(testFlow.flow.amrap.value.rounds.length, 1)
  const restored = harness({ initial: testFlow.stored })
  await restored.flow.recover()
  assert.equal(restored.flow.amrap.value.rounds.length, 1)
  assert.equal(restored.flow.execution.value.results.length, 3)
})

test('a saved complete final round can be finalized after reload without another round write', async () => {
  const firstVisit = harness()
  await firstVisit.flow.recover()
  await firstVisit.flow.start()
  for (let round = 0; round < 5; round += 1) await firstVisit.flow.completeRound()
  await firstVisit.flow.finish()
  assert.equal(await firstVisit.flow.saveFinalRound(['exercise-1', 'exercise-2', 'exercise-3']), true)
  const savedExecution = firstVisit.stored

  const afterReload = harness({ initial: savedExecution })
  await afterReload.flow.recover()
  assert.equal(afterReload.flow.amrap.value.rounds.length, 6)
  assert.equal(afterReload.flow.execution.value.results.length, 18)
  assert.equal(await afterReload.flow.finalize([]), true)
  assert.equal(afterReload.flow.execution.value.results.length, 18)
  assert.equal(
    afterReload.writes.some(([, input]) => input?.action === 'saveFinalRound'),
    false,
  )
})

test('recovery fills missing results for server-confirmed rounds without adding metrics or rounds', async () => {
  const startedAt = new Date(Date.now() - 60_000).toISOString()
  const finishedAt = new Date(Date.now() - 1_000).toISOString()
  const amrap = {
    blockKey: 'amrap-block',
    startedAt,
    rounds: Array.from({ length: 5 }, (_, index) => ({
      roundIndex: index + 1,
      finishedAt: new Date(Date.parse(startedAt) + (index + 1) * 5_000).toISOString(),
    })),
    finishedAt,
    finishReason: 'time_limit',
    activeSeconds: 60,
  }
  const existingResult = {
    type: 'circuit',
    id: randomUUID(),
    blockKey: 'amrap-block',
    plannedExerciseKey: 'exercise-1',
    actualExerciseKey: 'movement-1',
    round: { kind: 'amrap', roundIndex: 1 },
    status: 'performed',
  }
  const testFlow = harness({
    initial: execution({ amrap, results: [existingResult] }),
  })

  await testFlow.flow.recover()

  assert.equal(testFlow.flow.amrap.value.rounds.length, 5)
  assert.equal(testFlow.flow.execution.value.results.length, 15)
  assert.equal(testFlow.flow.canClose.value, true)
  assert.equal(testFlow.flow.reconciliationError.value, null)
  assert.ok(testFlow.flow.execution.value.results.every((result) => result.actualMetrics === undefined))
  assert.deepEqual(testFlow.flow.amrap.value, amrap)
  assert.equal(await testFlow.flow.finalize([]), true)
  assert.equal(testFlow.flow.execution.value.results.length, 15)
  assert.equal(testFlow.flow.isClosed.value, true)
  for (let roundIndex = 1; roundIndex <= 5; roundIndex += 1) {
    assert.equal(
      testFlow.flow.execution.value.results.filter(
        (result) => result.round.kind === 'amrap' && result.round.roundIndex === roundIndex,
      ).length,
      3,
    )
  }
})
