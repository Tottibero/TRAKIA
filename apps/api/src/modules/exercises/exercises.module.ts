import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ExerciseCatalogKey } from './exercise-catalog-key.entity.js'
import { Exercise } from './exercise.entity.js'
import { ExerciseCatalogService } from './exercise-catalog.service.js'
import { ExerciseEnrichmentService } from './exercise-enrichment.service.js'
import { ExercisesController } from './exercises.controller.js'
import { WgerExerciseClient } from './wger-exercise-client.js'

export {
  ExerciseCatalogConflictError,
  ExerciseCatalogService,
  InvalidExerciseCatalogKeyError,
  type ExerciseCatalogKeyReference,
  type ExerciseCatalogSummary,
} from './exercise-catalog.service.js'
export { ExerciseEnrichmentService } from './exercise-enrichment.service.js'

@Module({
  controllers: [ExercisesController],
  imports: [TypeOrmModule.forFeature([Exercise, ExerciseCatalogKey])],
  providers: [
    ExerciseCatalogService,
    ExerciseEnrichmentService,
    { provide: WgerExerciseClient, useFactory: () => new WgerExerciseClient() },
  ],
  exports: [ExerciseCatalogService, ExerciseEnrichmentService],
})
export class ExercisesModule {}
