import type { ExerciseDefinition } from '@trakia/contracts'

export const EXERCISE_CATALOG_FILE_NAME = 'exercise-catalog.json'

export function createExerciseCatalogDocument(exercises: ExerciseDefinition[]) {
  return {
    format: 'trakia.exercise-catalog' as const,
    version: 1 as const,
    exercises,
  }
}

type DownloadEnvironment = Pick<typeof globalThis, 'Blob' | 'URL' | 'document' | 'setTimeout'>

export function downloadExerciseCatalog(
  exercises: ExerciseDefinition[],
  environment: DownloadEnvironment = globalThis,
): void {
  const document = createExerciseCatalogDocument(exercises)
  const contents = `${JSON.stringify(document, null, 2)}\n`
  const blob = new environment.Blob([contents], { type: 'application/json;charset=utf-8' })
  const url = environment.URL.createObjectURL(blob)
  const link = environment.document.createElement('a')
  link.href = url
  link.download = EXERCISE_CATALOG_FILE_NAME
  link.style.display = 'none'
  environment.document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    environment.setTimeout(() => environment.URL.revokeObjectURL(url), 1000)
  }
}
