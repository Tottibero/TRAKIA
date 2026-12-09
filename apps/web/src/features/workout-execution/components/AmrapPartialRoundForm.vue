<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import type { WorkoutExecution } from '@trakia/contracts'
import { metricPillColorClass } from '../../../shared/utils/metric-pill-presentation'
import { resolveAmrapRoundTargets } from '../amrap-round-targets.ts'
import { selectedExerciseKey } from '../exercise-selection.ts'

const props = defineProps<{
  execution: WorkoutExecution
  blockKey: string
  roundIndex: number
  online: boolean
  saving: boolean
  canSave: boolean
}>()
const emit = defineEmits<{
  save: [appearanceKeys: string[]]
}>()
const selected = reactive<Record<string, boolean>>({})
const block = computed(() =>
  props.execution.snapshot.session.blocks.find(
    (candidate) =>
      candidate.type === 'circuit' && candidate.mode === 'amrap' && candidate.key === props.blockKey,
  ),
)
const rows = computed(() => {
  if (block.value?.type !== 'circuit' || block.value.mode !== 'amrap') return []
  return block.value.exercises.map((appearance) => {
    const actualKey = selectedExerciseKey(props.execution, props.blockKey, appearance)
    const exercise = props.execution.snapshot.exercises.find(({ key }) => key === actualKey)!
    const alternativeKey = appearance.alternatives?.find(({ exerciseKey }) => exerciseKey === actualKey)?.key
    const targets = resolveAmrapRoundTargets(
      appearance,
      exercise.supportedMetrics,
      props.roundIndex,
      alternativeKey,
    )
    const result = props.execution.results.find(
      (candidate) =>
        candidate.type === 'circuit' &&
        candidate.blockKey === props.blockKey &&
        candidate.plannedExerciseKey === appearance.key &&
        candidate.round.kind === 'amrap' &&
        candidate.round.roundIndex === props.roundIndex,
    )
    return { appearance, exercise, targets, result }
  })
})

watch(
  rows,
  (currentRows) => {
    for (const row of currentRows) {
      selected[row.appearance.key] = row.result?.status === 'performed'
    }
  },
  { immediate: true, deep: true },
)

function formatTarget(value: number | undefined, metric: string) {
  if (value === undefined) return null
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
  return (
    metricPillColorClass(metric) ??
    (metric === 'duration'
      ? 'amrap-target-pill--time'
      : metric === 'distance'
        ? 'amrap-target-pill--distance'
        : '')
  )
}

function submit() {
  emit(
    'save',
    rows.value.filter(({ appearance }) => selected[appearance.key]).map(({ appearance }) => appearance.key),
  )
}
</script>

<template>
  <form class="space-y-3" @submit.prevent="submit">
    <h2 class="text-base font-semibold text-[var(--trakia-text)]">Última ronda</h2>
    <ul class="divide-y divide-white/10 border-y border-white/10">
      <li v-for="(row, index) in rows" :key="row.appearance.key" class="py-2">
        <label
          class="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-base text-[var(--trakia-text)]"
        >
          <input
            class="mt-1 size-5 shrink-0 accent-[var(--trakia-primary-action)]"
            type="checkbox"
            :checked="Boolean(selected[row.appearance.key])"
            :disabled="saving || !online || Boolean(row.result)"
            @change="selected[row.appearance.key] = ($event.target as HTMLInputElement).checked"
          />
          <span class="min-w-0 flex-1">
            <span class="block break-words font-semibold">{{ row.exercise.name }}</span>
            <span
              v-if="Object.keys(row.targets).length"
              class="mt-1 flex flex-wrap gap-1.5"
              :aria-label="`Objetivos de ${row.exercise.name}`"
            >
              <template v-for="(target, metric) in row.targets" :key="metric">
                <span
                  v-if="target !== undefined"
                  class="inline-flex min-h-8 max-w-full items-center rounded-full border border-[var(--trakia-border)] bg-[var(--trakia-surface-raised)] px-2.5 py-1 text-xs font-medium leading-tight text-[var(--trakia-text)]"
                  :class="targetToneClass(metric)"
                >
                  {{ formatTarget(target, metric) }}
                </span>
              </template>
            </span>
          </span>
          <span
            v-if="row.result"
            class="shrink-0 pt-1 text-xs font-medium"
            :class="
              row.result.status === 'performed'
                ? 'text-[var(--trakia-success)]'
                : 'text-[var(--trakia-muted)]'
            "
          >
            {{ row.result.status === 'performed' ? 'Guardado' : 'Omitido' }}
          </span>
          <span v-else class="sr-only">Ejercicio {{ index + 1 }}</span>
        </label>
      </li>
    </ul>
    <button
      class="inline-flex min-h-14 w-full items-center justify-center rounded-lg bg-[var(--trakia-accent-action)] px-5 py-4 text-base font-semibold text-[var(--trakia-accent-action-foreground)] transition-colors hover:bg-[var(--trakia-accent-action-hover)] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--trakia-focus)] disabled:cursor-not-allowed disabled:opacity-60"
      type="submit"
      :disabled="saving || !online || !canSave"
    >
      {{ saving ? 'Finalizando…' : 'Finalizar AMRAP' }}
    </button>
  </form>
</template>
