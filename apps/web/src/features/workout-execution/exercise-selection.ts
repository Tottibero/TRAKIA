import { resolveExerciseTargets, type WorkoutExecution } from '@trakia/contracts'
import type {
  ExerciseSelectionGroup,
  ExerciseSelectionOption,
} from './components/WorkoutExerciseSelectionPanel.vue'

export function plannedSelectionGroups(
  execution: WorkoutExecution,
  blockKey: string,
  contextIndex?: number,
): ExerciseSelectionGroup[] {
  const block = execution.snapshot.session.blocks.find(({ key }) => key === blockKey)
  if (!block || (block.type !== 'sets' && !(block.type === 'circuit' && block.mode === 'rounds'))) return []
  return block.exercises.map((appearance) => {
    const current =
      execution.exerciseSelections?.find(
        (selection) => selection.blockKey === blockKey && selection.plannedExerciseKey === appearance.key,
      )?.exerciseKey ?? appearance.exerciseKey
    const options = [
      { key: appearance.key, exerciseKey: appearance.exerciseKey, targetOverrides: undefined, primary: true },
      ...(appearance.alternatives ?? []).map((alternative) => ({ ...alternative, primary: false })),
    ]
    return {
      plannedExerciseKey: appearance.key,
      title:
        execution.snapshot.exercises.find(({ key }) => key === appearance.exerciseKey)?.name ??
        appearance.exerciseKey,
      selectedExerciseKey: current,
      options: options.map((option) => {
        const exercise = execution.snapshot.exercises.find(({ key }) => key === option.exerciseKey)!
        const indexedOverrides =
          'overridesBySet' in appearance
            ? appearance.overridesBySet
            : 'overridesByRound' in appearance
              ? appearance.overridesByRound
              : undefined
        const override =
          contextIndex === undefined
            ? undefined
            : indexedOverrides?.find(({ index }) => index === contextIndex)?.targetOverrides
        const targets = resolveExerciseTargets(appearance as never, exercise.supportedMetrics, {
          targetOverrides: { ...(option.targetOverrides ?? {}), ...(override ?? {}) },
        })
        const targetStrings = Object.entries(targets).map(([metric, value]) =>
          metric === 'rpe'
            ? `RPE ${value}`
            : `${value} ${metric === 'weight' ? 'kg' : metric === 'duration' ? 's' : metric === 'distance' ? 'm' : metric === 'calories' ? 'kcal' : 'reps'}`,
        )
        return {
          exerciseKey: option.exerciseKey,
          name: exercise.name,
          category: exercise.category,
          externalReferences: exercise.externalReferences,
          targets: targetStrings,
          primary: option.primary,
        } satisfies ExerciseSelectionOption
      }),
    }
  })
}

export function blockHasAlternatives(execution: WorkoutExecution, blockKey: string): boolean {
  return plannedSelectionGroups(execution, blockKey).some(({ options }) => options.length > 1)
}

export function blockSelectionConfirmed(execution: WorkoutExecution, blockKey: string): boolean {
  const groups = plannedSelectionGroups(execution, blockKey)
  return (
    groups.length > 0 &&
    groups.every(({ plannedExerciseKey }) =>
      execution.exerciseSelections?.some(
        (selection) => selection.blockKey === blockKey && selection.plannedExerciseKey === plannedExerciseKey,
      ),
    )
  )
}

export function selectedExerciseKey(
  execution: WorkoutExecution,
  blockKey: string,
  appearance: { key: string; exerciseKey: string },
): string {
  return (
    execution.exerciseSelections?.find(
      (selection) => selection.blockKey === blockKey && selection.plannedExerciseKey === appearance.key,
    )?.exerciseKey ?? appearance.exerciseKey
  )
}

export function blockDisplayName(key: string, kind: 'sets' | 'circuit') {
  if (kind === 'circuit') return 'Superserie'
  return key.replace(/-/g, ' ').replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase())
}
