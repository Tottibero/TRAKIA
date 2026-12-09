export const exerciseEnrichmentQueryKeys: {
  all: string[]
  catalog: (exerciseKey: string) => readonly ['exercise-enrichment', 'catalog', string]
  execution: (
    executionId: string,
    exerciseKey: string,
  ) => readonly ['exercise-enrichment', 'execution', string, string]
}
