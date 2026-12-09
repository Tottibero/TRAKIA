import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  blockDisplayName,
  blockHasAlternatives,
  blockSelectionConfirmed,
  plannedSelectionGroups,
  selectedExerciseKey,
} from '../src/features/workout-execution/exercise-selection.ts'

const execution = {
  id: 'ca4e2374-2ec9-4c0d-bc57-9ba4a6b53291',
  planKey: 'plan',
  sessionKey: 'session',
  snapshot: {
    session: {
      type: 'session',
      key: 'session',
      date: '2026-11-26',
      blocks: [
        {
          type: 'sets',
          key: 'main-lifts',
          restBetweenSetsSeconds: 90,
          exercises: [
            {
              key: 'squat',
              exerciseKey: 'back-squat',
              sets: 3,
              targets: { reps: 8, weight: 70 },
              alternatives: [
                { key: 'goblet', exerciseKey: 'goblet-squat', targetOverrides: { weight: 20 } },
                { key: 'front', exerciseKey: 'front-squat', targetOverrides: { weight: 55 } },
                { key: 'machine', exerciseKey: 'machine-squat', targetOverrides: { weight: null } },
              ],
              overridesBySet: [{ index: 2, targetOverrides: { reps: 6 } }],
            },
          ],
        },
        {
          type: 'circuit',
          key: 'superset',
          mode: 'rounds',
          rounds: 2,
          exercises: [
            {
              key: 'press',
              exerciseKey: 'bench-press',
              targets: { reps: 8 },
              alternatives: [{ key: 'incline', exerciseKey: 'incline-press', targetOverrides: { reps: 10 } }],
              overridesByRound: [{ index: 2, targetOverrides: { reps: 6 } }],
            },
            { key: 'row', exerciseKey: 'cable-row', targets: { reps: 10 } },
          ],
        },
        {
          type: 'circuit',
          key: 'amrap',
          mode: 'amrap',
          maxDurationSeconds: 300,
          exercises: [
            {
              key: 'burpees',
              exerciseKey: 'burpee',
              targets: { reps: 8 },
              alternatives: [
                { key: 'step-back', exerciseKey: 'step-back-burpee', targetOverrides: { reps: 12 } },
              ],
              overridesByRound: [{ index: 2, targetOverrides: { reps: 6 } }],
            },
            { key: 'bike', exerciseKey: 'stationary-bike', targets: { duration: 30 } },
          ],
        },
      ],
    },
    exercises: [
      ...['back-squat', 'goblet-squat', 'front-squat', 'machine-squat'].map((key) => ({
        key,
        name: key,
        category: 'strength',
        supportedMetrics: ['reps', 'weight'],
        externalReferences: [],
      })),
      ...['bench-press', 'incline-press', 'cable-row'].map((key) => ({
        key,
        name: key,
        category: 'strength',
        supportedMetrics: ['reps', 'weight'],
        externalReferences: [],
      })),
      ...['burpee', 'step-back-burpee', 'stationary-bike'].map((key) => ({
        key,
        name: key,
        category: 'strength',
        supportedMetrics: key === 'stationary-bike' ? ['duration'] : ['reps'],
        externalReferences: [],
      })),
    ],
  },
  status: 'in_progress',
  startedAt: '2026-11-26T09:00:00Z',
  pauses: [],
  results: [],
  corrections: [],
}

test('no alternatives keeps the existing direct route without creating a selection screen', () => {
  const mainOnly = structuredClone(execution)
  mainOnly.snapshot.session.blocks[0].exercises[0].alternatives = []
  assert.equal(blockHasAlternatives(mainOnly, 'main-lifts'), false)
  assert.deepEqual(plannedSelectionGroups(mainOnly, 'main-lifts'), [
    {
      plannedExerciseKey: 'squat',
      title: 'back-squat',
      selectedExerciseKey: 'back-squat',
      options: [
        {
          exerciseKey: 'back-squat',
          name: 'back-squat',
          category: 'strength',
          externalReferences: [],
          targets: ['8 reps', '70 kg'],
          primary: true,
        },
      ],
    },
  ])
})

test('selection groups expose the principal and all three planned alternatives with resolved targets', () => {
  const groups = plannedSelectionGroups(execution, 'main-lifts', 2)
  assert.equal(groups[0].options.length, 4)
  assert.equal(groups[0].selectedExerciseKey, 'back-squat')
  assert.deepEqual(
    groups[0].options.map(({ targets }) => targets),
    [['6 reps', '70 kg'], ['6 reps', '20 kg'], ['6 reps', '55 kg'], ['6 reps']],
  )
  assert.equal(blockHasAlternatives(execution, 'main-lifts'), true)
})

test('HIIT selection groups preserve work and active-rest appearances, overrides, and phase windows', () => {
  const withIntervals = structuredClone(execution)
  withIntervals.snapshot.session.blocks.push({
    type: 'intervals',
    key: 'hiit',
    cycles: 3,
    phases: [
      {
        type: 'work',
        key: 'work-one',
        windowSeconds: 30,
        exercise: {
          key: 'work-one-exercise',
          exerciseKey: 'burpee',
          targets: { duration: 30 },
          alternatives: [{ key: 'bike-one', exerciseKey: 'air-bike', targetOverrides: { duration: 35 } }],
        },
      },
      {
        type: 'work',
        key: 'work-two',
        windowSeconds: 20,
        exercise: {
          key: 'work-two-exercise',
          exerciseKey: 'burpee',
          targets: { duration: 20 },
          alternatives: [{ key: 'bike-two', exerciseKey: 'air-bike', targetOverrides: { duration: 25 } }],
        },
      },
      {
        type: 'rest',
        key: 'active-rest',
        windowSeconds: 40,
        exercise: {
          key: 'walk-appearance',
          exerciseKey: 'walk',
          targets: { distance: 80 },
          alternatives: [{ key: 'easy-bike', exerciseKey: 'easy-bike', targetOverrides: { distance: 60 } }],
        },
      },
      { type: 'rest', key: 'passive-rest', windowSeconds: 15 },
    ],
  })
  withIntervals.snapshot.exercises.push(
    ...[
      ['burpee', 'Burpee', ['duration']],
      ['air-bike', 'Air bike', ['duration']],
      ['walk', 'Caminar suave', ['distance']],
      ['easy-bike', 'Pedaleo suave', ['distance']],
    ].map(([key, name, supportedMetrics]) => ({
      key,
      name,
      category: 'cardio',
      supportedMetrics,
      externalReferences: [],
    })),
  )

  const groups = plannedSelectionGroups(withIntervals, 'hiit')
  assert.deepEqual(
    groups.map(({ plannedExerciseKey, title }) => [plannedExerciseKey, title]),
    [
      ['work-one-exercise', 'Trabajo · 30 s'],
      ['work-two-exercise', 'Trabajo · 20 s'],
      ['walk-appearance', 'Descanso activo · 40 s'],
    ],
  )
  assert.equal(groups[0].selectedExerciseKey, 'burpee')
  assert.deepEqual(groups[0].options[1].targets, ['35 s'])
  assert.deepEqual(groups[2].options[1].targets, ['60 m'])
  assert.equal(withIntervals.snapshot.session.blocks.at(-1).phases[0].windowSeconds, 30)
  assert.equal(blockHasAlternatives(withIntervals, 'hiit'), true)
  assert.equal(blockSelectionConfirmed(withIntervals, 'hiit'), false)

  withIntervals.exerciseSelections = groups.map(({ plannedExerciseKey }) => ({
    blockKey: 'hiit',
    plannedExerciseKey,
    exerciseKey: 'air-bike',
  }))
  assert.equal(blockSelectionConfirmed(withIntervals, 'hiit'), true)
  assert.equal(
    selectedExerciseKey(withIntervals, 'hiit', { key: 'work-two-exercise', exerciseKey: 'burpee' }),
    'air-bike',
  )
})

test('server-confirmed choices restore directly and circuit targets follow the selected appearance and round', () => {
  const recovered = {
    ...execution,
    exerciseSelections: [
      { blockKey: 'main-lifts', plannedExerciseKey: 'squat', exerciseKey: 'goblet-squat' },
      { blockKey: 'superset', plannedExerciseKey: 'press', exerciseKey: 'incline-press' },
      { blockKey: 'superset', plannedExerciseKey: 'row', exerciseKey: 'cable-row' },
    ],
  }
  assert.equal(blockSelectionConfirmed(recovered, 'main-lifts'), true)
  assert.equal(
    selectedExerciseKey(recovered, 'main-lifts', { key: 'squat', exerciseKey: 'back-squat' }),
    'goblet-squat',
  )
  const group = plannedSelectionGroups(recovered, 'superset', 2)[0]
  assert.equal(group.selectedExerciseKey, 'incline-press')
  assert.deepEqual(group.options[1].targets, ['6 reps'])
  assert.equal(blockDisplayName('main-lifts'), 'Main Lifts')
})

test('AMRAP selection groups include every appearance and resolve chosen alternative targets', () => {
  const groups = plannedSelectionGroups(execution, 'amrap', 2)
  assert.equal(groups.length, 2)
  assert.deepEqual(
    groups[0].options.map(({ targets }) => targets),
    [['6 reps'], ['6 reps']],
  )
  assert.deepEqual(
    groups[1].options.map(({ targets }) => targets),
    [['30 s']],
  )
  assert.equal(blockHasAlternatives(execution, 'amrap'), true)
  const confirmed = {
    ...execution,
    exerciseSelections: [
      { blockKey: 'amrap', plannedExerciseKey: 'burpees', exerciseKey: 'step-back-burpee' },
      { blockKey: 'amrap', plannedExerciseKey: 'bike', exerciseKey: 'stationary-bike' },
    ],
  }
  assert.equal(blockSelectionConfirmed(confirmed, 'amrap'), true)
  assert.equal(
    selectedExerciseKey(confirmed, 'amrap', { key: 'burpees', exerciseKey: 'burpee' }),
    'step-back-burpee',
  )
})
