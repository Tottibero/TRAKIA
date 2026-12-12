import type { ExerciseDefinition } from '@trakia/contracts'
import { apiRequest } from '../../../shared/api/http'
import { loadPublicExerciseCatalog } from './exerciseCatalogResponse'

export async function getPublicExerciseCatalog(): Promise<ExerciseDefinition[]> {
  return loadPublicExerciseCatalog(apiRequest)
}
