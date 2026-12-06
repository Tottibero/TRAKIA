<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useQueries } from '@tanstack/vue-query'
import type {
  ExerciseCategory,
  ExerciseEnrichmentResponse,
  ExerciseExternalReference,
} from '@trakia/contracts'
import ExerciseMediaCard from './ExerciseMediaCard.vue'
import ExerciseMediaDetail from './ExerciseMediaDetail.vue'
import { getExecutionExerciseEnrichment } from '../api/exercise-enrichment'
import { exerciseEnrichmentQueryKeys } from '../exercise-enrichment-queries.js'
import { useExecutionExerciseEnrichment } from '../useExerciseEnrichment'

export type ExerciseSelectionOption = {
  exerciseKey: string
  name: string
  category: ExerciseCategory
  externalReferences?: ExerciseExternalReference[]
  targets: string[]
  primary?: boolean
  enrichment?: ExerciseEnrichmentResponse
}
export type ExerciseSelectionGroup = {
  plannedExerciseKey: string
  title: string
  selectedExerciseKey: string
  options: ExerciseSelectionOption[]
}

const props = defineProps<{
  executionId: string
  blockName: string
  groups: ExerciseSelectionGroup[]
  saving?: boolean
  error?: boolean
  errorMessage?: string
  buttonLabel?: string
}>()
const emit = defineEmits<{
  confirm: [selections: Array<{ plannedExerciseKey: string; exerciseKey: string }>]
}>()
const localSelections = ref<Record<string, string>>({})
const infoExerciseKey = ref<string | null>(null)
const infoOption = computed(() =>
  props.groups
    .flatMap(({ options }) => options)
    .find(({ exerciseKey }) => exerciseKey === infoExerciseKey.value),
)
const enrichmentExerciseKeys = computed(() => [
  ...new Set(
    props.groups.flatMap(({ options }) =>
      options
        .filter(({ externalReferences }) =>
          externalReferences?.some((reference) => reference.provider === 'wger'),
        )
        .map(({ exerciseKey }) => exerciseKey),
    ),
  ),
])
const enrichmentQueries = useQueries({
  queries: computed(() =>
    enrichmentExerciseKeys.value.map((exerciseKey) => ({
      queryKey: exerciseEnrichmentQueryKeys.execution(props.executionId, exerciseKey),
      queryFn: () => getExecutionExerciseEnrichment(props.executionId, exerciseKey),
      staleTime: 5 * 60 * 1000,
      retry: false,
      refetchOnWindowFocus: false,
    })),
  ),
})
const enrichmentByExerciseKey = computed(
  () =>
    new Map(
      enrichmentExerciseKeys.value.map(
        (exerciseKey, index) => [exerciseKey, enrichmentQueries.value[index]?.data] as const,
      ),
    ),
)
const loadingEnrichmentKeys = computed(
  () => new Set(enrichmentExerciseKeys.value.filter((_, index) => enrichmentQueries.value[index]?.isPending)),
)
const enrichmentQuery = useExecutionExerciseEnrichment(
  computed(() => props.executionId),
  computed(() => infoExerciseKey.value ?? undefined),
)

watch(
  () => props.groups,
  (groups) => {
    localSelections.value = Object.fromEntries(
      groups.map(({ plannedExerciseKey, selectedExerciseKey }) => [plannedExerciseKey, selectedExerciseKey]),
    )
  },
  { immediate: true, deep: true },
)

function select(plannedExerciseKey: string, exerciseKey: string) {
  localSelections.value[plannedExerciseKey] = exerciseKey
}

function confirm() {
  emit(
    'confirm',
    props.groups.map(({ plannedExerciseKey }) => ({
      plannedExerciseKey,
      exerciseKey: localSelections.value[plannedExerciseKey] ?? '',
    })),
  )
}
</script>

<template>
  <section class="w-full space-y-5" :aria-label="blockName">
    <h1 class="break-words text-center text-2xl font-semibold leading-tight tracking-[-0.035em]">
      {{ blockName }}
    </h1>
    <fieldset v-for="group in groups" :key="group.plannedExerciseKey" class="min-w-0">
      <legend v-if="groups.length > 1" class="mb-2 text-base font-semibold">{{ group.title }}</legend>
      <div class="grid grid-cols-2 gap-3">
        <ExerciseMediaCard
          v-for="option in group.options"
          :key="option.exerciseKey"
          :exercise-key="option.exerciseKey"
          :name="option.name"
          :category="option.category"
          :targets="option.targets"
          :external-references="option.externalReferences"
          :enrichment="enrichmentByExerciseKey.get(option.exerciseKey) ?? option.enrichment"
          :loading="loadingEnrichmentKeys.has(option.exerciseKey)"
          :selected="localSelections[group.plannedExerciseKey] === option.exerciseKey"
          :primary="option.primary"
          @select="select(group.plannedExerciseKey, $event)"
          @info="infoExerciseKey = $event"
        />
      </div>
    </fieldset>
    <p v-if="error && errorMessage" class="text-center text-sm text-[var(--trakia-danger)]" role="alert">
      {{ errorMessage }}
    </p>
    <p
      v-else-if="saving"
      class="text-center text-sm text-[var(--trakia-muted)]"
      role="status"
      aria-live="polite"
    >
      Guardando…
    </p>
    <button
      class="inline-flex min-h-14 w-full items-center justify-center rounded-lg bg-[#C81F19] px-5 py-4 text-base font-semibold text-white transition-colors hover:bg-[#A91B16] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#FE514A] disabled:cursor-not-allowed disabled:opacity-60"
      type="button"
      :disabled="saving || groups.some(({ plannedExerciseKey }) => !localSelections[plannedExerciseKey])"
      @click="confirm"
    >
      {{ buttonLabel ?? 'Continuar' }}
    </button>
    <ExerciseMediaDetail
      v-if="infoOption"
      :name="infoOption.name"
      :category="infoOption.category"
      :external-references="infoOption.externalReferences"
      :enrichment="enrichmentQuery.data.value ?? infoOption.enrichment"
      @close="infoExerciseKey = null"
    />
  </section>
</template>
