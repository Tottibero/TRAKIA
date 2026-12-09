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
  if (
    !block ||
    (block.type !== 'sets' &&
      !(block.type === 'circuit' && (block.mode === 'rounds' || block.mode === 'amrap')) &&
      block.type !== 'intervals')
  )
    return []
  const appearances =
    block.type === 'intervals'
      ? block.phases.flatMap((phase) => (phase.exercise ? [{ phase, appearance: phase.exercise }] : []))
      : block.exercises.map((appearance) => ({ appearance, phase: undefined }))
  return appearances.map(({ appearance, phase }) => {
    const current =
      execution.exerciseSelections?.find(
        (selection) => selection.blockKey === blockKey && selection.plannedExerciseKey === appearance.key,
      )?.exerciseKey ?? appearance.exerciseKey
    const options = [
      {
        key: appearance.key,
        exerciseKey: appearance.exerciseKey,
        alternativeKey: undefined,
        primary: true,
      },
      ...(appearance.alternatives ?? []).map((alternative) => ({
        exerciseKey: alternative.exerciseKey,
        alternativeKey: alternative.key,
        primary: false,
      })),
    ]
    return {
      plannedExerciseKey: appearance.key,
      title: phase
        ? `${phase.type === 'work' ? 'Trabajo' : phase.exercise ? 'Descanso activo' : 'Descanso pasivo'} · ${phase.windowSeconds} s`
        : (execution.snapshot.exercises.find(({ key }) => key === appearance.exerciseKey)?.name ??
          appearance.exerciseKey),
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
          alternativeKey: option.alternativeKey,
          targetOverrides: override,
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

export function blockDisplayName(key: string) {
  return key.replace(/-/g, ' ').replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase())
}
