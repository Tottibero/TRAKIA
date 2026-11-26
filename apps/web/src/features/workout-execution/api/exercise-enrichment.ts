import { ExerciseEnrichmentResponseSchema, type ExerciseEnrichmentResponse } from '@trakia/contracts'
import { apiRequest } from '../../../shared/api/http'

export async function getCatalogExerciseEnrichment(
  exerciseKey: string,
  signal?: AbortSignal,
): Promise<ExerciseEnrichmentResponse> {
  const response = await apiRequest<unknown>(`/exercises/${encodeURIComponent(exerciseKey)}/enrichment`, {
    signal,
  })
  return ExerciseEnrichmentResponseSchema.parse(response)
}

export async function getExecutionExerciseEnrichment(
  executionId: string,
  exerciseKey: string,
  signal?: AbortSignal,
): Promise<ExerciseEnrichmentResponse> {
  const response = await apiRequest<unknown>(
    `/workouts/executions/${encodeURIComponent(executionId)}/exercises/${encodeURIComponent(exerciseKey)}/enrichment`,
    { signal },
  )
  return ExerciseEnrichmentResponseSchema.parse(response)
}
