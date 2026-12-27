import type { WorkoutExecution } from '@trakia/contracts'
import type { DeepReadonly } from 'vue'

export interface WorkoutSessionExportContext {
  sessionName?: string
  sessionDate?: string
}

export interface WorkoutSessionExport {
  format: 'trakia.completed-session'
  version: 1
  session: {
    name?: string
    plannedDate?: string
    startedAt: string
    finishedAt?: string
  }
  blocks: Array<Record<string, unknown> & { type: 'sets' | 'circuit' | 'intervals' }>
}

export function createWorkoutSessionExport(
  execution: DeepReadonly<WorkoutExecution>,
  context?: WorkoutSessionExportContext,
): WorkoutSessionExport
export function workoutSessionFilename(sessionName?: string, finishedAt?: string): string
export function downloadWorkoutSessionJson(
  execution: DeepReadonly<WorkoutExecution>,
  context?: WorkoutSessionExportContext,
): void
