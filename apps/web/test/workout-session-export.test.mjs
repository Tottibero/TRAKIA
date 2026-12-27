import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  createWorkoutSessionExport,
  downloadWorkoutSessionJson,
  workoutSessionFilename,
} from '../src/features/workout-execution/session-export.js'

const summaryView = readFileSync(
  new URL('../src/features/workout-execution/components/WorkoutExecutionSummary.vue', import.meta.url),
  'utf8',
)
const detailView = readFileSync(
  new URL('../src/features/training-plan-calendar/views/TrainingPlanSessionDetailView.vue', import.meta.url),
  'utf8',
)

const exercise = (key, name, supportedMetrics) => ({
  key,
  name,
  category: 'strength',
  supportedMetrics,
  externalReferences: [],
})

function completedExecution(blocks, exercises, results, extra = {}) {
  return {
    id: '24983cfb-a1cb-455a-ac1e-5cc6210c629b',
    planKey: 'strength-plan',
    sessionKey: 'monday',
    snapshot: { session: { type: 'session', key: 'monday', date: '2026-12-13', blocks }, exercises },
    status: 'completed',
    startedAt: '2026-12-13T10:00:00.000Z',
    finishedAt: '2026-12-13T10:45:00.000Z',
    pauses: [],
    results,
    corrections: [
      {
        id: 'c092101a-42e8-496e-bb4d-57d14d9c84ab',
        resultId: '4d10f179-4acf-4cbb-961c-a9e1d548a1b7',
        correctedAt: '2026-12-13T10:40:00.000Z',
        reason: 'dato personal que no se exporta',
        changes: [{ field: 'reps', before: 7, after: 8 }],
      },
    ],
    feeling: 'bien',
    observations: 'dato personal que no se exporta',
    ...extra,
  }
}

function strengthExecution() {
  const block = {
    type: 'sets',
    key: 'strength',
    restBetweenSetsSeconds: 90,
    exercises: [
      {
        key: 'bench-press',
        exerciseKey: 'bench',
        sets: 3,
        targets: { reps: 8, weight: 40 },
        alternatives: [{ key: 'dumbbell-press', exerciseKey: 'dumbbell', targetOverrides: { weight: 20 } }],
        overridesBySet: [{ index: 2, targetOverrides: { reps: null } }],
      },
    ],
  }
  return completedExecution(
    [block],
    [
      exercise('bench', 'Press banca', ['reps', 'weight', 'rpe']),
      exercise('dumbbell', 'Press con mancuernas', ['reps', 'weight', 'rpe']),
    ],
    [
      {
        type: 'sets',
        id: '4d10f179-4acf-4cbb-961c-a9e1d548a1b7',
        blockKey: 'strength',
        plannedExerciseKey: 'bench-press',
        actualExerciseKey: 'dumbbell',
        status: 'performed',
        unit: { kind: 'planned', setIndex: 1 },
        actualMetrics: { reps: 8, weightKg: 20, rpe: 7 },
      },
      {
        type: 'sets',
        id: 'ab9f7fe2-9ec8-4f70-a6e6-0d8c49375a4c',
        blockKey: 'strength',
        plannedExerciseKey: 'bench-press',
        status: 'skipped',
        unit: { kind: 'planned', setIndex: 2 },
      },
    ],
  )
}

test('strength export keeps plan separate from completed, omitted, and unrecorded units', () => {
  const source = strengthExecution()
  const before = structuredClone(source)
  const document = createWorkoutSessionExport(source, {
    sessionName: 'Fuerza tren superior',
    sessionDate: '2026-12-13',
  })

  assert.equal(document.format, 'trakia.completed-session')
  assert.equal(document.version, 1)
  assert.deepEqual(document.session, {
    name: 'Fuerza tren superior',
    plannedDate: '2026-12-13',
    startedAt: source.startedAt,
    finishedAt: source.finishedAt,
  })
  const block = document.blocks[0]
  assert.equal(block.planned.exercises[0].targets.weightKg, 40)
  assert.deepEqual(block.planned.exercises[0].targetOverridesBySet, [{ set: 2, values: { reps: null } }])
  assert.deepEqual(
    block.execution.exercises[0].units.map(({ status }) => status),
    ['performed', 'omitted', 'not_recorded'],
  )
  assert.equal(block.execution.exercises[0].units[0].exerciseUsed, 'Press con mancuernas')
  assert.deepEqual(block.execution.exercises[0].units[0].metrics, {
    reps: 8,
    weightKg: 20,
    rpe: 7,
  })
  assert.equal('metrics' in block.execution.exercises[0].units[1], false)
  assert.equal('metrics' in block.execution.exercises[0].units[2], false)
  assert.deepEqual(block.execution.exercises[0].units[2].unrecordedMetrics, ['reps', 'weightKg', 'rpe'])
  assert.deepEqual(source, before)
  assert.doesNotMatch(
    JSON.stringify(document),
    /24983cfb|4d10f179|dato personal|corrections|feeling|observations/,
  )

  const complete = structuredClone(source)
  complete.results[1] = {
    ...complete.results[1],
    actualExerciseKey: 'bench',
    status: 'performed',
    actualMetrics: { reps: 8, weightKg: 40 },
  }
  complete.results.push({
    ...complete.results[1],
    id: '512e7a82-a001-4cee-957f-a3cc247ac5cf',
    unit: { kind: 'planned', setIndex: 3 },
  })
  assert.equal(createWorkoutSessionExport(complete).blocks[0].execution.status, 'complete')
})

test('fixed circuit export reports per-exercise outcomes and records each round duration once', () => {
  const block = {
    type: 'circuit',
    key: 'circuit',
    mode: 'rounds',
    rounds: 2,
    exercises: [
      { key: 'squat', exerciseKey: 'squat' },
      { key: 'row', exerciseKey: 'row' },
    ],
  }
  const execution = completedExecution(
    [block],
    [exercise('squat', 'Sentadilla', ['reps']), exercise('row', 'Remo', ['reps'])],
    [
      {
        type: 'circuit',
        id: '4d10f179-4acf-4cbb-961c-a9e1d548a1b7',
        blockKey: 'circuit',
        plannedExerciseKey: 'squat',
        actualExerciseKey: 'squat',
        status: 'performed',
        round: { kind: 'planned', roundIndex: 1 },
        actualMetrics: { reps: 12 },
        activeSeconds: 54,
      },
      {
        type: 'circuit',
        id: 'ab9f7fe2-9ec8-4f70-a6e6-0d8c49375a4c',
        blockKey: 'circuit',
        plannedExerciseKey: 'row',
        actualExerciseKey: 'row',
        status: 'performed',
        round: { kind: 'planned', roundIndex: 1 },
        actualMetrics: { reps: 10 },
      },
      {
        type: 'circuit',
        id: '512e7a82-a001-4cee-957f-a3cc247ac5cf',
        blockKey: 'circuit',
        plannedExerciseKey: 'squat',
        status: 'skipped',
        round: { kind: 'planned', roundIndex: 2 },
      },
    ],
    {
      circuitRounds: [
        {
          blockKey: 'circuit',
          roundIndex: 1,
          startedAt: '2026-12-13T10:00:00.000Z',
          finishedAt: '2026-12-13T10:00:55.000Z',
          activeSeconds: 55,
        },
      ],
    },
  )
  const blockExport = createWorkoutSessionExport(execution).blocks[0]

  assert.equal(blockExport.type, 'circuit')
  assert.equal(blockExport.planned.mode, 'rounds')
  assert.equal(blockExport.execution.status, 'partial')
  assert.deepEqual(blockExport.execution.rounds, [
    { round: 1, status: 'performed', activeSeconds: 55 },
    { round: 2, status: 'not_recorded' },
  ])
  assert.deepEqual(
    blockExport.execution.exercises.map(({ status }) => status),
    ['performed', 'omitted', 'performed', 'not_recorded'],
  )
  assert.equal(JSON.stringify(blockExport.execution.exercises).includes('activeSeconds'), false)

  const complete = structuredClone(execution)
  complete.results[2] = {
    ...complete.results[2],
    status: 'performed',
    actualExerciseKey: 'squat',
    actualMetrics: { reps: 12 },
  }
  complete.results.push({
    ...complete.results[2],
    id: 'c092101a-42e8-496e-bb4d-57d14d9c84ab',
    plannedExerciseKey: 'row',
    actualExerciseKey: 'row',
    round: { kind: 'planned', roundIndex: 2 },
  })
  complete.circuitRounds.push({
    ...complete.circuitRounds[0],
    roundIndex: 2,
    startedAt: '2026-12-13T10:01:00.000Z',
    finishedAt: '2026-12-13T10:01:55.000Z',
  })
  assert.equal(createWorkoutSessionExport(complete).blocks[0].execution.status, 'complete')
})

test('AMRAP export preserves complete and partial rounds without inventing repetitions', () => {
  const block = {
    type: 'circuit',
    key: 'amrap',
    mode: 'amrap',
    maxDurationSeconds: 300,
    exercises: [
      { key: 'burpee', exerciseKey: 'burpee' },
      { key: 'situp', exerciseKey: 'situp' },
    ],
  }
  const execution = completedExecution(
    [block],
    [exercise('burpee', 'Burpee', ['reps']), exercise('situp', 'Abdominales', ['reps'])],
    [
      {
        type: 'circuit',
        id: '4d10f179-4acf-4cbb-961c-a9e1d548a1b7',
        blockKey: 'amrap',
        plannedExerciseKey: 'burpee',
        actualExerciseKey: 'burpee',
        status: 'performed',
        round: { kind: 'amrap', roundIndex: 1 },
        actualMetrics: { reps: 8 },
      },
      {
        type: 'circuit',
        id: 'ab9f7fe2-9ec8-4f70-a6e6-0d8c49375a4c',
        blockKey: 'amrap',
        plannedExerciseKey: 'situp',
        actualExerciseKey: 'situp',
        status: 'performed',
        round: { kind: 'amrap', roundIndex: 1 },
        actualMetrics: { reps: 12 },
      },
      {
        type: 'circuit',
        id: '512e7a82-a001-4cee-957f-a3cc247ac5cf',
        blockKey: 'amrap',
        plannedExerciseKey: 'burpee',
        actualExerciseKey: 'burpee',
        status: 'performed',
        round: { kind: 'amrap', roundIndex: 2 },
        actualMetrics: { reps: 4 },
      },
    ],
    {
      amrap: {
        blockKey: 'amrap',
        startedAt: '2026-12-13T10:00:00.000Z',
        rounds: [{ roundIndex: 1, finishedAt: '2026-12-13T10:01:00.000Z' }],
        finishedAt: '2026-12-13T10:01:30.000Z',
        finishReason: 'early',
        activeSeconds: 90,
      },
    },
  )
  const blockExport = createWorkoutSessionExport(execution).blocks[0]

  assert.equal(blockExport.planned.maxDurationSeconds, 300)
  assert.equal(blockExport.execution.activeSeconds, 90)
  assert.equal(blockExport.execution.finishReason, 'early')
  assert.deepEqual(blockExport.execution.rounds, [
    { round: 1, status: 'completed' },
    { round: 2, status: 'partial' },
  ])
  assert.deepEqual(
    blockExport.execution.exercises.map(({ status }) => status),
    ['performed', 'performed', 'performed', 'not_recorded'],
  )
  assert.equal(blockExport.execution.exercises[3].unit.round, 2)

  const complete = structuredClone(execution)
  complete.results = complete.results.filter((result) => result.round.roundIndex === 1)
  assert.equal(createWorkoutSessionExport(complete).blocks[0].execution.status, 'complete')
})

test('interval export distinguishes planned rest, completed work, interrupted work, and omitted work', () => {
  const block = {
    type: 'intervals',
    key: 'hiit',
    cycles: 3,
    phases: [
      { type: 'work', key: 'work', windowSeconds: 30, exercise: { key: 'sprint', exerciseKey: 'run' } },
      { type: 'rest', key: 'rest', windowSeconds: 15 },
    ],
  }
  const execution = completedExecution(
    [block],
    [
      exercise('run', 'Carrera', ['reps', 'distance', 'rpe']),
      exercise('run-fast', 'Carrera rápida', ['reps', 'distance', 'rpe']),
    ],
    [
      {
        type: 'intervals',
        id: '4d10f179-4acf-4cbb-961c-a9e1d548a1b7',
        blockKey: 'hiit',
        cycleIndex: 1,
        phaseKey: 'work',
        status: 'completed',
        actualMetrics: { reps: 20 },
        activeSeconds: 28,
        windowProgressSeconds: 30,
      },
      {
        type: 'intervals',
        id: 'ab9f7fe2-9ec8-4f70-a6e6-0d8c49375a4c',
        blockKey: 'hiit',
        cycleIndex: 2,
        phaseKey: 'work',
        status: 'interrupted',
        activeSeconds: 9,
        windowProgressSeconds: 9,
      },
      {
        type: 'intervals',
        id: '512e7a82-a001-4cee-957f-a3cc247ac5cf',
        blockKey: 'hiit',
        cycleIndex: 3,
        phaseKey: 'work',
        status: 'skipped',
      },
    ],
    {
      exerciseSelections: [{ blockKey: 'hiit', plannedExerciseKey: 'sprint', exerciseKey: 'run-fast' }],
    },
  )
  const blockExport = createWorkoutSessionExport(execution).blocks[0]

  assert.deepEqual(
    blockExport.planned.phases.map(({ type, durationSeconds }) => [type, durationSeconds]),
    [
      ['work', 30],
      ['rest', 15],
    ],
  )
  assert.deepEqual(
    blockExport.execution.cycles.map(({ phases }) => phases.map(({ status }) => status)),
    [
      ['completed', 'not_tracked'],
      ['interrupted', 'not_tracked'],
      ['omitted', 'not_tracked'],
    ],
  )
  assert.deepEqual(blockExport.execution.cycles[0].phases[0].metrics, { reps: 20 })
  assert.equal(blockExport.execution.cycles[0].phases[0].exerciseUsed, 'Carrera rápida')
  assert.deepEqual(blockExport.execution.cycles[0].phases[0].unrecordedMetrics, ['distanceMeters', 'rpe'])
  assert.equal(blockExport.execution.cycles[1].phases[0].activeSeconds, 9)
  assert.equal(blockExport.execution.cycles[2].phases[0].status, 'omitted')
  assert.equal(blockExport.execution.status, 'partial')

  const complete = structuredClone(execution)
  complete.results[1].status = 'completed'
  complete.results[1].actualMetrics = { reps: 18 }
  complete.results[2].status = 'completed'
  complete.results[2].actualMetrics = { reps: 15 }
  complete.results[2].actualExerciseKey = 'run'
  complete.results[2].activeSeconds = 26
  complete.results[2].windowProgressSeconds = 30
  assert.equal(createWorkoutSessionExport(complete).blocks[0].execution.status, 'complete')
})

test('filename is safe and the mobile/shared summary exposes a full-width accessible export action', () => {
  assert.equal(
    workoutSessionFilename('Fuerza: tren superior', '2026-12-13T10:00:00Z'),
    'fuerza-tren-superior-2026-12-13.json',
  )
  assert.match(summaryView, /Exportar sesión JSON/)
  assert.match(summaryView, /role="status" aria-live="polite"/)
  assert.match(summaryView, /role="alert"/)
  assert.match(summaryView, /width: 100%/)
  assert.match(summaryView, /execution-summary__export-button:focus-visible/)
  assert.ok(
    summaryView.indexOf('class="execution-summary__export"') <
      summaryView.indexOf('class="execution-summary__results"'),
  )
  assert.match(summaryView, /Descarga iniciada\./)
  assert.match(summaryView, /Vuelve a intentarlo\./)
  assert.match(summaryView, /downloadWorkoutSessionJson\(props\.execution/)
  assert.match(detailView, /:session-date="sessionQuery\.data\.value\.session\.date"/)
})

test('download initiates a valid application/json Blob and cleans up its temporary link', async (t) => {
  const originalDocument = globalThis.document
  const originalWindow = globalThis.window
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const calls = []
  const blobs = []
  const link = {
    click() {
      calls.push('click')
    },
    remove() {
      calls.push('remove')
    },
  }
  globalThis.document = {
    body: {
      append(value) {
        assert.equal(value, link)
        calls.push('append')
      },
    },
    createElement(tag) {
      assert.equal(tag, 'a')
      return link
    },
  }
  globalThis.window = {
    setTimeout(callback, delay) {
      assert.equal(delay, 1000)
      calls.push('revoke-scheduled')
      return 1
    },
  }
  URL.createObjectURL = (blob) => {
    assert.equal(blob.type, 'application/json;charset=utf-8')
    blobs.push(blob)
    calls.push('create-url')
    return 'blob:session'
  }
  URL.revokeObjectURL = (url) => {
    assert.equal(url, 'blob:session')
    calls.push('revoke')
  }
  t.after(() => {
    globalThis.document = originalDocument
    globalThis.window = originalWindow
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
  })

  const source = strengthExecution()
  downloadWorkoutSessionJson(source, { sessionName: 'Fuerza' })
  assert.equal(link.download, 'fuerza-2026-12-13.json')
  assert.equal(link.hidden, true)
  const parsed = JSON.parse(await blobs[0].text())
  assert.equal(parsed.format, 'trakia.completed-session')
  assert.equal(parsed.session.name, 'Fuerza')
  assert.deepEqual(calls, ['create-url', 'append', 'click', 'remove', 'revoke-scheduled'])
  assert.equal(source.status, 'completed')
})

test('download failures propagate so the summary can offer a recoverable error', (t) => {
  const originalCreateObjectURL = URL.createObjectURL
  URL.createObjectURL = () => {
    throw new Error('unavailable')
  }
  t.after(() => {
    URL.createObjectURL = originalCreateObjectURL
  })
  assert.throws(() => downloadWorkoutSessionJson(strengthExecution()), /unavailable/)
})
