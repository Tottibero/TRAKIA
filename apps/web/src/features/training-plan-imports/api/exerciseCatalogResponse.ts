import { ExerciseDefinitionSchema, type ExerciseDefinition } from '@trakia/contracts'

export async function loadPublicExerciseCatalog(
  request: (path: string) => Promise<unknown>,
): Promise<ExerciseDefinition[]> {
  const response = await request('/exercises/keys')
  if (!Array.isArray(response)) throw new Error('Invalid exercise catalog response')
  return response.map((definition) => ExerciseDefinitionSchema.parse(definition))
}
