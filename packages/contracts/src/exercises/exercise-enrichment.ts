import { z } from 'zod'
import { WgerExerciseReferenceSchema } from './exercise.js'

const AttributionSchema = z
  .object({
    author: z.string().trim().min(1),
    authorUrl: z.url().optional(),
    title: z.string().trim().min(1).optional(),
    license: z.string().trim().min(1),
    licenseUrl: z.url(),
    sourceUrl: z.url().optional(),
  })
  .strict()
export type ExerciseContentAttribution = z.infer<typeof AttributionSchema>

export const ExerciseEnrichmentStatusSchema = z.enum([
  'available',
  'no_content',
  'reference_missing',
  'not_found',
  'temporarily_unavailable',
])
export type ExerciseEnrichmentStatus = z.infer<typeof ExerciseEnrichmentStatusSchema>

export const ExerciseEnrichmentPathParamsSchema = z
  .object({
    exerciseKey: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  })
  .strict()
export type ExerciseEnrichmentPathParams = z.infer<typeof ExerciseEnrichmentPathParamsSchema>

export const WorkoutSnapshotExerciseEnrichmentPathParamsSchema = z
  .object({
    executionId: z.uuid(),
    exerciseKey: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  })
  .strict()
export type WorkoutSnapshotExerciseEnrichmentPathParams = z.infer<
  typeof WorkoutSnapshotExerciseEnrichmentPathParamsSchema
>

const ExerciseImageEnrichmentSchema = z
  .object({
    url: z.url(),
    attribution: AttributionSchema,
  })
  .strict()

const ExerciseEnrichmentContentSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    nameAttribution: AttributionSchema.optional(),
    description: z.string().trim().min(1).optional(),
    descriptionAttribution: AttributionSchema.optional(),
    mainImage: ExerciseImageEnrichmentSchema.optional(),
    additionalImages: z.array(ExerciseImageEnrichmentSchema),
  })
  .strict()

export const ExerciseEnrichmentResponseSchema = z
  .object({
    exerciseKey: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    exerciseName: z.string().trim().min(1),
    status: ExerciseEnrichmentStatusSchema,
    reference: WgerExerciseReferenceSchema.optional(),
    content: ExerciseEnrichmentContentSchema.optional(),
    retryAfterSeconds: z.number().int().positive().optional(),
  })
  .strict()
  .superRefine((response, context) => {
    if (response.status === 'available' && !response.content) {
      context.addIssue({
        code: 'custom',
        path: ['content'],
        message: 'Available enrichment requires a content object, which may contain no media.',
      })
    }
    if (response.status !== 'available' && response.content) {
      context.addIssue({
        code: 'custom',
        path: ['content'],
        message: 'Unavailable enrichment cannot include provider content.',
      })
    }
  })
export type ExerciseEnrichmentResponse = z.infer<typeof ExerciseEnrichmentResponseSchema>
