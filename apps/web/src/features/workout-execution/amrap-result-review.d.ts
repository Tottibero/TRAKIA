import type { ActualMetrics, CircuitResult } from '@trakia/contracts'

export interface AmrapMetricField {
  key: keyof ActualMetrics
  label: string
  unit: string
  target?: number
}

export interface AmrapMetricReviewRow {
  rowKey: string
  roundIndex: number
  fields: AmrapMetricField[]
  appearance: { key: string }
  exercise: { key: string; name: string }
  result?: CircuitResult
}

export type AmrapMetricDraft = Partial<Record<keyof ActualMetrics, string>>

export function getAmrapMetricFields(supportedMetrics: readonly string[], targets: object): AmrapMetricField[]
export function initializeAmrapMetricDrafts(
  rows: readonly AmrapMetricReviewRow[],
  drafts: Record<string, AmrapMetricDraft>,
): void
export function actualAmrapMetricsFromDraft(
  draft: AmrapMetricDraft,
  fields: readonly AmrapMetricField[],
): Partial<ActualMetrics>
export function sameAmrapMetrics(left?: Partial<ActualMetrics>, right?: Partial<ActualMetrics>): boolean
export function saveAmrapMetricDrafts(input: {
  rows: readonly AmrapMetricReviewRow[]
  drafts: Record<string, AmrapMetricDraft>
  saveResult: (
    row: AmrapMetricReviewRow,
    actualMetrics: Partial<ActualMetrics>,
  ) => Promise<{ result: CircuitResult }>
  onResult: (result: CircuitResult, row: AmrapMetricReviewRow) => void
}): Promise<{
  savedCount: number
  failedRows: Array<{ row: AmrapMetricReviewRow; actualMetrics: Partial<ActualMetrics>; error: unknown }>
  invalidRows: Array<{ row: AmrapMetricReviewRow; error: unknown }>
}>
