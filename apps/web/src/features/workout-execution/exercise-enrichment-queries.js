export const exerciseEnrichmentQueryKeys = {
  all: ['exercise-enrichment'],
  catalog: (exerciseKey) => ['exercise-enrichment', 'catalog', exerciseKey],
  execution: (executionId, exerciseKey) => ['exercise-enrichment', 'execution', executionId, exerciseKey],
}
