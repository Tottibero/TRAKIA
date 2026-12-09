import { computed, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { getCatalogExerciseEnrichment, getExecutionExerciseEnrichment } from './api/exercise-enrichment'
import { exerciseEnrichmentQueryKeys } from './exercise-enrichment-queries.js'

type MaybeRef<T> = T | Ref<T>

function asComputed<T>(value: MaybeRef<T>): Ref<T> {
  return computed(() => (value && typeof value === 'object' && 'value' in value ? value.value : value) as T)
}

export function useCatalogExerciseEnrichment(exerciseKey: MaybeRef<string | undefined>) {
  const key = asComputed(exerciseKey)
  return useQuery({
    queryKey: computed(() => exerciseEnrichmentQueryKeys.catalog(key.value ?? '')),
    enabled: computed(() => Boolean(key.value)),
    queryFn: ({ queryKey, signal }) => getCatalogExerciseEnrichment(String(queryKey[2]), signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

export function useExecutionExerciseEnrichment(
  executionId: MaybeRef<string | undefined>,
  exerciseKey: MaybeRef<string | undefined>,
) {
  const id = asComputed(executionId)
  const key = asComputed(exerciseKey)
  return useQuery({
    queryKey: computed(() => exerciseEnrichmentQueryKeys.execution(id.value ?? '', key.value ?? '')),
    enabled: computed(() => Boolean(id.value && key.value)),
    queryFn: ({ queryKey, signal }) =>
      getExecutionExerciseEnrichment(String(queryKey[2]), String(queryKey[3]), signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  })
}
