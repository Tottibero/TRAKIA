import { BadRequestException, Controller, Get, NotFoundException, Param } from '@nestjs/common'
import { ExerciseEnrichmentPathParamsSchema } from '@trakia/contracts'
import { Public } from '../../config/public-route.decorator.js'
import { ExerciseCatalogService } from './exercise-catalog.service.js'
import { ExerciseEnrichmentService } from './exercise-enrichment.service.js'

@Controller('exercises')
export class ExercisesController {
  constructor(
    private readonly catalog: ExerciseCatalogService,
    private readonly enrichment: ExerciseEnrichmentService,
  ) {}

  @Get('keys')
  @Public()
  async getKeys() {
    return this.catalog.listPublicDefinitions()
  }

  @Get(':exerciseKey/enrichment')
  async getEnrichment(@Param() params: unknown) {
    const parsed = ExerciseEnrichmentPathParamsSchema.safeParse(params)
    if (!parsed.success)
      throw new BadRequestException({
        code: 'INVALID_REQUEST',
        message: 'La clave del ejercicio no es válida.',
      })
    const response = await this.enrichment.findByCatalogKey(parsed.data.exerciseKey)
    if (!response) throw new NotFoundException({ code: 'NOT_FOUND', message: 'No se encontró el ejercicio.' })
    return response
  }
}
