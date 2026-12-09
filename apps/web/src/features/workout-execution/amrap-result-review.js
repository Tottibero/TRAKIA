const metricDefinitions = {
  reps: { key: 'reps', label: 'Repeticiones', unit: 'reps' },
  weight: { key: 'weightKg', label: 'Peso', unit: 'kg' },
  rpe: { key: 'rpe', label: 'RPE', unit: '' },
  duration: { key: 'durationSeconds', label: 'Duración', unit: 's' },
  distance: { key: 'distanceMeters', label: 'Distancia', unit: 'm' },
  calories: { key: 'calories', label: 'Calorías', unit: 'kcal' },
}

export function getAmrapMetricFields(supportedMetrics, targets) {
  return supportedMetrics.flatMap((metric) => {
    const definition = metricDefinitions[metric]
    return definition ? [{ ...definition, target: targets[metric] }] : []
  })
}

export function initializeAmrapMetricDrafts(rows, drafts) {
  for (const row of rows) {
    if (row.result?.status !== 'performed') continue
    const draft = (drafts[row.rowKey] ??= {})
    for (const field of row.fields) {
      if (Object.hasOwn(draft, field.key)) continue
      const value = row.result.actualMetrics?.[field.key] ?? field.target
      if (value !== undefined) draft[field.key] = String(value)
    }
  }
}

export function actualAmrapMetricsFromDraft(draft, fields) {
  const actualMetrics = {}
  for (const field of fields) {
    const value = draft[field.key]?.trim()
    if (!value) continue
    const number = Number(value)
    if (
      !Number.isFinite(number) ||
      (field.key === 'reps' ? number < 0 || !Number.isInteger(number) : number <= 0)
    ) {
      throw new Error(`Revisa el valor de ${field.label.toLowerCase()}.`)
    }
    actualMetrics[field.key] = number
  }
  return actualMetrics
}

export function sameAmrapMetrics(left = {}, right = {}) {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].every((key) => left[key] === right[key])
}

export async function saveAmrapMetricDrafts({ rows, drafts, saveResult, onResult }) {
  const submissions = []
  const invalidRows = []

  for (const row of rows) {
    if (row.result?.status !== 'performed') continue
    try {
      const actualMetrics = actualAmrapMetricsFromDraft(drafts[row.rowKey] ?? {}, row.fields)
      if (!sameAmrapMetrics(actualMetrics, row.result.actualMetrics ?? {}))
        submissions.push({ row, actualMetrics })
    } catch (error) {
      invalidRows.push({ row, error })
    }
  }
  if (invalidRows.length) return { savedCount: 0, failedRows: [], invalidRows }

  const failedRows = []
  let savedCount = 0
  for (const submission of submissions) {
    try {
      const response = await saveResult(submission.row, submission.actualMetrics)
      if (response.result?.type !== 'circuit') throw new Error('Respuesta de resultado AMRAP inválida.')
      onResult(response.result, submission.row)
      savedCount += 1
    } catch (error) {
      failedRows.push({ ...submission, error })
    }
  }
  return { savedCount, failedRows, invalidRows }
}
