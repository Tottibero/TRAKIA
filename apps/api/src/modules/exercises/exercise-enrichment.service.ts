import { Injectable } from '@nestjs/common'
import type { Exercise, ExerciseEnrichmentResponse, ExerciseExternalReference } from '@trakia/contracts'
import { ExerciseCatalogService } from './exercise-catalog.service.js'
import { WgerExerciseClient } from './wger-exercise-client.js'

@Injectable()
export class ExerciseEnrichmentService {
  constructor(
    private readonly catalog: ExerciseCatalogService,
    private readonly wger: WgerExerciseClient,
  ) {}

  async findByCatalogKey(key: string): Promise<ExerciseEnrichmentResponse | null> {
    const exercise = await this.catalog.findByKey(key)
    if (!exercise) return null
    return this.findForExercise(exercise)
  }

  async findForExercise(
    exercise: Pick<Exercise, 'key' | 'name' | 'externalReferences'>,
  ): Promise<ExerciseEnrichmentResponse> {
    return this.wger.enrich(exercise.key, exercise.name, exercise.externalReferences)
  }

  async findForSnapshotExercise(input: {
    key: string
    name: string
    externalReferences: ExerciseExternalReference[] | undefined
  }): Promise<ExerciseEnrichmentResponse> {
    return this.wger.enrich(input.key, input.name, input.externalReferences)
  }
}
