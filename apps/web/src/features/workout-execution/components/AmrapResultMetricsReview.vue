<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { CircuitResult, WorkoutExecution } from '@trakia/contracts'
import { resolveAmrapRoundTargets } from '../amrap-round-targets.ts'
import { metricPillColorClass } from '../../../shared/utils/metric-pill-presentation'
import {
  getAmrapMetricFields,
  initializeAmrapMetricDrafts,
  saveAmrapMetricDrafts,
  actualAmrapMetricsFromDraft,
  sameAmrapMetrics,
  type AmrapMetricDraft,
} from '../amrap-result-review.js'
import { recordWorkoutExecutionResult } from '../api/execution'
import { actualMetricInputConstraints } from '../metric-input-constraints'
import { selectedExerciseKey } from '../exercise-selection.ts'

const props = defineProps<{
  execution: WorkoutExecution
  blockKey: string
  online: boolean
}>()
const emit = defineEmits<{
  resultUpdated: [result: CircuitResult]
}>()

const metricDrafts = reactive<Record<string, AmrapMetricDraft>>({})
const errors = reactive<Record<string, string>>({})
const saving = ref(false)
const statusMessage = ref('')

const block = computed(() =>
  props.execution.snapshot.session.blocks.find(
    (candidate) =>
      candidate.type === 'circuit' && candidate.mode === 'amrap' && candidate.key === props.blockKey,
  ),
)

const rounds = computed(() => {
  const currentBlock = block.value
  if (currentBlock?.type !== 'circuit' || currentBlock.mode !== 'amrap') return []
  const roundRecords = props.execution.amrap?.blockKey === props.blockKey ? props.execution.amrap.rounds : []
  const completedRounds = roundRecords.map((round) => ({
    roundIndex: round.roundIndex,
    isPartial: false,
    exercises: currentBlock.exercises.map((appearance) => {
      const result = props.execution.results.find(
        (candidate): candidate is CircuitResult =>
          candidate.type === 'circuit' &&
          candidate.blockKey === props.blockKey &&
          candidate.plannedExerciseKey === appearance.key &&
          candidate.round.kind === 'amrap' &&
          candidate.round.roundIndex === round.roundIndex,
      )
      const actualKey =
        result?.actualExerciseKey ?? selectedExerciseKey(props.execution, props.blockKey, appearance)
      const exercise = props.execution.snapshot.exercises.find(({ key }) => key === actualKey)!
      const alternativeKey = appearance.alternatives?.find(
        ({ exerciseKey }) => exerciseKey === actualKey,
      )?.key
      const targets = resolveAmrapRoundTargets(
        appearance,
        exercise.supportedMetrics,
        round.roundIndex,
        alternativeKey,
      )
      return {
        rowKey: `${props.blockKey}:${round.roundIndex}:${appearance.key}`,
        roundIndex: round.roundIndex,
        isPartial: false,
        appearance,
        exercise,
        targets,
        result,
        fields: getAmrapMetricFields(exercise.supportedMetrics, targets),
      }
    }),
  }))
  const partialRoundIndex = roundRecords.length + 1
  const partialResults = props.execution.results.filter(
    (result): result is CircuitResult =>
      result.type === 'circuit' &&
      result.blockKey === props.blockKey &&
      result.round.kind === 'amrap' &&
      result.round.roundIndex === partialRoundIndex,
  )
  if (!partialResults.length) return completedRounds
  const partialRows = partialResults.flatMap((result) => {
    const appearance = currentBlock.exercises.find(({ key }) => key === result.plannedExerciseKey)
    if (!appearance) return []
    const actualKey =
      result.actualExerciseKey ?? selectedExerciseKey(props.execution, props.blockKey, appearance)
    const exercise = props.execution.snapshot.exercises.find(({ key }) => key === actualKey)!
    const alternativeKey = appearance.alternatives?.find(({ exerciseKey }) => exerciseKey === actualKey)?.key
    const targets = resolveAmrapRoundTargets(
      appearance,
      exercise.supportedMetrics,
      partialRoundIndex,
      alternativeKey,
    )
    return [
      {
        rowKey: `${props.blockKey}:${partialRoundIndex}:${appearance.key}`,
        roundIndex: partialRoundIndex,
        isPartial: true,
        appearance,
        exercise,
        targets,
        result,
        fields: getAmrapMetricFields(exercise.supportedMetrics, targets),
      },
    ]
  })
  return [...completedRounds, { roundIndex: partialRoundIndex, isPartial: true, exercises: partialRows }]
})
type ReviewRow = (typeof rounds.value)[number]['exercises'][number]
const rows = computed(() =>
  rounds.value.flatMap(({ exercises, isPartial }) => exercises.map((row) => ({ ...row, isPartial }))),
)
const hasChanges = computed(() => rows.value.some(hasMetricDraft))

watch(rows, (currentRows) => initializeAmrapMetricDrafts(currentRows, metricDrafts), {
  immediate: true,
  deep: true,
})

function formatTarget(value: number | undefined, metric: string) {
  if (value === undefined) return ''
  if (metric === 'rpe') return `RPE ${value}`
  const units: Record<string, string> = {
    reps: 'reps',
    weight: 'kg',
    duration: 's',
    distance: 'm',
    calories: 'kcal',
  }
  return `${value} ${units[metric] ?? metric}`
}

function targetToneClass(metric: string) {
  return metricPillColorClass(metric)
}

function inputValue(row: ReviewRow, field: ReviewRow['fields'][number]) {
  return metricDrafts[row.rowKey]?.[field.key] ?? ''
}

function setMetric(row: ReviewRow, field: ReviewRow['fields'][number], value: string) {
  ;(metricDrafts[row.rowKey] ??= {})[field.key] = value
  delete errors[row.rowKey]
  statusMessage.value = ''
}

function hasMetricDraft(row: ReviewRow) {
  if (row.result?.status !== 'performed') return false
  try {
    return !sameAmrapMetrics(
      actualAmrapMetricsFromDraft(metricDrafts[row.rowKey] ?? {}, row.fields),
      row.result.actualMetrics,
    )
  } catch {
    return true
  }
}

async function saveAllMetrics() {
  if (!props.online || saving.value || !hasChanges.value) return
  saving.value = true
  statusMessage.value = ''
  for (const key of Object.keys(errors)) delete errors[key]

  try {
    const outcome = await saveAmrapMetricDrafts({
      rows: rows.value,
      drafts: metricDrafts,
      saveResult: async (row, actualMetrics) => {
        const response = await recordWorkoutExecutionResult(props.execution.id, {
          result: {
            type: 'circuit',
            id: row.result!.id,
            blockKey: props.blockKey,
            plannedExerciseKey: row.appearance.key,
            actualExerciseKey: row.result!.actualExerciseKey ?? row.exercise.key,
            round: { kind: 'amrap', roundIndex: row.roundIndex },
            status: 'performed',
            ...(Object.keys(actualMetrics).length ? { actualMetrics } : {}),
          },
        })
        if (response.result.type !== 'circuit') throw new Error('Respuesta de resultado AMRAP inválida.')
        return { result: response.result }
      },
      onResult: (result, row) => {
        emit('resultUpdated', result)
        metricDrafts[row.rowKey] = Object.fromEntries(
          row.fields.map((field) => [field.key, String(result.actualMetrics?.[field.key] ?? '')]),
        )
      },
    })

    for (const { row, error } of outcome.invalidRows)
      errors[row.rowKey] = error instanceof Error ? error.message : 'Revisa las métricas de este ejercicio.'
    for (const { row } of outcome.failedRows) errors[row.rowKey] = 'No se guardó. Puedes reintentarlo.'

    if (outcome.failedRows.length) {
      statusMessage.value =
        outcome.savedCount > 0
          ? 'Se guardaron algunos cambios. Reintenta para completar los restantes.'
          : 'No se guardaron los cambios. Reintenta.'
    } else if (outcome.savedCount > 0) {
      statusMessage.value = 'Métricas guardadas.'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form v-if="rounds.length" class="space-y-4" aria-label="Métricas AMRAP" @submit.prevent="saveAllMetrics">
    <ol class="grid gap-3">
      <li v-for="round in rounds" :key="round.roundIndex" class="min-w-0 py-1">
        <h2 class="text-base font-semibold text-[var(--trakia-text)]">
          {{ round.isPartial ? 'Última ronda parcial' : `Ronda ${round.roundIndex}` }}
        </h2>
        <ul class="mt-2 grid gap-3">
          <li v-for="row in round.exercises" :key="row.rowKey" class="min-w-0">
            <div class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 class="min-w-0 break-words text-sm font-semibold text-[var(--trakia-text)]">
                {{ row.exercise.name }}
              </h3>
              <span
                class="shrink-0 text-xs font-medium"
                :class="row.result ? 'text-[var(--trakia-success)]' : 'text-[var(--trakia-warning)]'"
              >
                {{ row.result ? 'Realizado' : 'Pendiente' }}
              </span>
            </div>
            <div
              v-if="row.result?.status === 'performed' && row.fields.length"
              class="mt-2 grid grid-cols-2 gap-2"
            >
              <div v-for="field in row.fields" :key="field.key" class="min-w-0">
                <label
                  class="block break-words text-sm font-medium text-[var(--trakia-text-strong)]"
                  :for="`amrap-${row.rowKey}-${field.key}`"
                >
                  {{ field.label }}<span v-if="field.unit"> ({{ field.unit }})</span>
                </label>
                <input
                  :id="`amrap-${row.rowKey}-${field.key}`"
                  class="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--trakia-border)] bg-[var(--trakia-surface)] px-3 text-base text-[var(--trakia-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--trakia-focus)] disabled:opacity-60"
                  type="number"
                  v-bind="actualMetricInputConstraints(field.key, { allowZeroReps: true })"
                  inputmode="decimal"
                  :value="inputValue(row, field)"
                  :disabled="saving || !online"
                  @input="setMetric(row, field, ($event.target as HTMLInputElement).value)"
                />
              </div>
            </div>
            <p v-else-if="row.result?.status === 'performed'" class="mt-1 text-sm text-[var(--trakia-muted)]">
              Sin métricas configuradas.
            </p>
            <p v-if="errors[row.rowKey]" class="mt-1 text-sm text-[var(--trakia-danger)]" role="alert">
              {{ errors[row.rowKey] }}
            </p>
            <ul
              v-if="row.result?.status !== 'performed' && Object.keys(row.targets).length"
              class="mt-1 flex max-w-full flex-wrap gap-1.5"
              :aria-label="`Objetivos de ${row.exercise.name}`"
            >
              <li
                v-for="(target, metric) in row.targets"
                :key="metric"
                class="inline-flex min-h-8 max-w-full items-center rounded-full border border-[var(--trakia-border)] bg-[var(--trakia-surface-raised)] px-2.5 py-1 text-xs font-medium leading-tight text-[var(--trakia-text-strong)]"
                :class="targetToneClass(metric)"
              >
                {{ formatTarget(target, metric) }}
              </li>
            </ul>
          </li>
        </ul>
      </li>
    </ol>
    <p v-if="statusMessage" class="text-sm text-[var(--trakia-text-strong)]" role="status">
      {{ statusMessage }}
    </p>
    <button
      class="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[var(--trakia-border)] bg-[var(--trakia-surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--trakia-text)] hover:border-[var(--trakia-muted-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--trakia-focus)] disabled:cursor-not-allowed disabled:opacity-50"
      type="submit"
      :disabled="saving || !online || !hasChanges"
    >
      {{ saving ? 'Guardando…' : 'Guardar métricas' }}
    </button>
  </form>
</template>
