import { z } from 'zod'

const StableKeySchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

export const WorkoutExerciseSelectionSchema = z
  .object({
    blockKey: StableKeySchema,
    plannedExerciseKey: StableKeySchema,
    exerciseKey: StableKeySchema,
  })
  .strict()
export type WorkoutExerciseSelection = z.infer<typeof WorkoutExerciseSelectionSchema>

export const WorkoutCircuitRoundExerciseSelectionSchema = z
  .object({ plannedExerciseKey: StableKeySchema, exerciseKey: StableKeySchema })
  .strict()
export type WorkoutCircuitRoundExerciseSelection = z.infer<typeof WorkoutCircuitRoundExerciseSelectionSchema>

export const WorkoutExecutionExerciseSelectionsRequestSchema = z
  .object({
    blockKey: StableKeySchema,
    selections: z
      .array(WorkoutCircuitRoundExerciseSelectionSchema)
      .min(1)
      .superRefine((selections, context) => {
        const keys = new Set<string>()
        selections.forEach(({ plannedExerciseKey }, index) => {
          if (keys.has(plannedExerciseKey)) {
            context.addIssue({
              code: 'custom',
              path: [index, 'plannedExerciseKey'],
              message: 'An appearance may only be selected once per update',
            })
          }
          keys.add(plannedExerciseKey)
        })
      }),
  })
  .strict()
export type WorkoutExecutionExerciseSelectionsRequest = z.infer<
  typeof WorkoutExecutionExerciseSelectionsRequestSchema
>

export const WorkoutExecutionExerciseSelectionsResponseSchema = z
  .object({
    executionId: z.uuid(),
    blockKey: StableKeySchema,
    exerciseSelections: z.array(WorkoutExerciseSelectionSchema),
  })
  .strict()
export type WorkoutExecutionExerciseSelectionsResponse = z.infer<
  typeof WorkoutExecutionExerciseSelectionsResponseSchema
>
