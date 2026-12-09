import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('../src/features/workout-execution/', import.meta.url)

async function source(path) {
  return readFile(new URL(path, root), 'utf8')
}

test('HIIT muestra multimedia para la fase con ejercicio y la omite en descanso pasivo', async () => {
  const view = await source('views/OnlineIntervalExecutionView.vue')
  const flow = await source('online-interval-flow.ts')
  assert.match(view, /import WorkoutExecutionExerciseMedia from/)
  assert.match(
    view,
    /v-if="flow\.activeTimer\.value && flow\.currentExerciseMedia\.value && flow\.execution\.value"/,
  )
  assert.match(view, /v-if="flow\.currentExerciseMedia\.value && flow\.execution\.value"/)
  assert.match(flow, /const currentExerciseMedia = computed\(\(\) => \{[\s\S]*selectionGroups/)
  assert.match(
    flow,
    /return group\?\.options\.find\(\(\{ exerciseKey \}\) => exerciseKey === group\.selectedExerciseKey\)/,
  )
  assert.match(flow, /currentExerciseMedia,/)
})

test('fuerza y superseries/circuitos usan la tarjeta multimedia de solo lectura', async () => {
  const strength = await source('views/OnlineStrengthExecutionView.vue')
  const circuitView = await source('views/OnlineCircuitExecutionView.vue')
  const circuitList = await source('components/OnlineCircuitExerciseList.vue')
  assert.match(strength, /WorkoutExecutionExerciseMedia[\s\S]*:exercise="flow\.plannedUnit\.value\.exercise"/)
  assert.match(circuitView, /:execution-id="props\.executionId"[\s\S]*:entries="flow\.entries\.value"/)
  assert.match(
    circuitList,
    /WorkoutExecutionExerciseMedia :execution-id="executionId" :exercise="entry\.exercise" compact/,
  )
})

test('AMRAP muestra una tarjeta por ejercicio en la lista, sin añadir selector', async () => {
  const view = await source('views/OnlineAmrapExecutionView.vue')
  assert.match(view, /import WorkoutExecutionExerciseMedia from/)
  assert.match(view, /<WorkoutExecutionExerciseMedia[\s\S]*:exercise="entry\.exercise"\s+compact\s*\/>/)
  assert.match(view, /flow\.needsInitialSelection\.value[\s\S]*WorkoutExerciseSelectionPanel/)
})

test('la tarjeta de ejecución se coloca junto al ejercicio y no controla timers', async () => {
  const activeMedia = await source('components/WorkoutExecutionExerciseMedia.vue')
  assert.match(activeMedia, /ExerciseMediaCard[\s\S]*ExerciseMediaDetail/)
  assert.match(activeMedia, /:loading="enrichment\.isPending\.value"/)
  assert.match(activeMedia, /hasWgerReference\.value \? props\.exercise\.key : undefined/)
  assert.doesNotMatch(
    activeMedia,
    /setInterval|timerDisplay|transitionWorkoutExecution|startWorkoutExecution/,
  )
})
