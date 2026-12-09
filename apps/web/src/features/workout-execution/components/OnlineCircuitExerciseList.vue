<script setup lang="ts">
import { metricPillColorClass } from '../../../shared/utils/metric-pill-presentation'
import WorkoutExecutionExerciseMedia from './WorkoutExecutionExerciseMedia.vue'
import type { OnlineCircuitEntry } from '../online-circuit-flow'

defineProps<{ executionId: string; entries: OnlineCircuitEntry[]; canChangeExercise?: boolean }>()
const emit = defineEmits<{ changeExercise: [appearanceKey: string] }>()

function targetDisplay(target: OnlineCircuitEntry['targets'][number]) {
  return target.metric === 'rpe'
    ? `RPE ${target.value}`
    : target.unit
      ? `${target.value} ${target.unit}`
      : String(target.value)
}
</script>

<template>
  <section aria-label="Ejercicios y objetivos de la ronda" class="space-y-3">
    <article v-for="entry in entries" :key="entry.appearance.key">
      <div class="space-y-2">
        <WorkoutExecutionExerciseMedia :execution-id="executionId" :exercise="entry.exercise" compact />
        <ul v-if="entry.targets.length" class="flex min-w-0 flex-wrap gap-1.5">
          <li
            v-for="target in entry.targets"
            :key="target.metric"
            class="inline-flex min-h-7 max-w-full items-center rounded-full border border-[var(--trakia-border)] bg-[var(--trakia-surface-raised)] px-2.5 py-1 text-xs font-medium leading-tight"
            :class="metricPillColorClass(target.metric)"
          >
            {{ targetDisplay(target) }}
          </li>
        </ul>
      </div>
      <p v-if="entry.saved" class="mt-1 text-sm text-[var(--trakia-success)]" role="status">
        Resultado guardado
      </p>
      <button
        v-if="canChangeExercise && entry.appearance.alternatives?.length"
        class="mt-1 min-h-10 px-1 text-sm font-medium text-[var(--trakia-text)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--trakia-focus)]"
        type="button"
        @click="emit('changeExercise', entry.appearance.key)"
      >
        Cambiar ejercicio
      </button>
    </article>
  </section>
</template>
