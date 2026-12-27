const METRIC_EXPORT_KEYS = {
  reps: 'reps',
  weight: 'weightKg',
  duration: 'durationSeconds',
  distance: 'distanceMeters',
  rpe: 'rpe',
  calories: 'calories',
}

const ACTUAL_METRIC_KEYS = new Set(Object.values(METRIC_EXPORT_KEYS))

function exerciseByKey(execution, key) {
  return execution.snapshot.exercises.find((exercise) => exercise.key === key)
}

function exerciseName(execution, key) {
  return exerciseByKey(execution, key)?.name
}

function appearanceForResult(execution, blockKey, plannedExerciseKey) {
  const block = execution.snapshot.session.blocks.find((item) => item.key === blockKey)
  if (!block) return undefined
  if (block.type === 'intervals') {
    return block.phases.find((phase) => phase.key === plannedExerciseKey)?.exercise
  }
  return block.exercises.find((appearance) => appearance.key === plannedExerciseKey)
}

function exportedTargets(targets) {
  if (!targets) return undefined
  const result = Object.fromEntries(
    Object.entries(targets).flatMap(([metric, value]) => {
      const key = METRIC_EXPORT_KEYS[metric]
      return key ? [[key, value]] : []
    }),
  )
  return Object.keys(result).length ? result : undefined
}

function targetOverrides(overrides, indexName) {
  if (!overrides?.length) return undefined
  return overrides.map(({ index, targetOverrides: values }) => ({
    [indexName]: index,
    values: exportedTargets(values) ?? {},
  }))
}

function plannedActivity(execution, appearance, block) {
  const activity = { exercise: exerciseName(execution, appearance.exerciseKey) }
  const targets = exportedTargets(appearance.targets)
  if (targets) activity.targets = targets
  const alternatives = (appearance.alternatives ?? []).flatMap((alternative) => {
    const name = exerciseName(execution, alternative.exerciseKey)
    if (!name) return []
    const value = { exercise: name }
    const alternativeTargets = exportedTargets(alternative.targetOverrides)
    if (alternativeTargets) value.targetOverrides = alternativeTargets
    return [value]
  })
  if (alternatives.length) activity.alternatives = alternatives
  if (block.type === 'sets') {
    activity.sets = appearance.sets
    const overrides = targetOverrides(appearance.overridesBySet, 'set')
    if (overrides) activity.targetOverridesBySet = overrides
  } else if (block.type === 'circuit' && appearance.overridesByRound?.length) {
    const overrides = targetOverrides(appearance.overridesByRound, 'round')
    if (overrides) activity.targetOverridesByRound = overrides
  }
  return activity
}

function plannedBlock(execution, block) {
  if (block.type === 'sets') {
    return {
      type: 'sets',
      planned: {
        restBetweenSetsSeconds: block.restBetweenSetsSeconds,
        ...(block.restAfterSeconds !== undefined ? { restAfterSeconds: block.restAfterSeconds } : {}),
        exercises: block.exercises.map((item) => plannedActivity(execution, item, block)),
      },
    }
  }
  if (block.type === 'circuit') {
    const planned = {
      mode: block.mode,
      exercises: block.exercises.map((item) => plannedActivity(execution, item, block)),
    }
    if (block.mode === 'rounds') planned.rounds = block.rounds
    else planned.maxDurationSeconds = block.maxDurationSeconds
    if (block.mode === 'rounds' && block.restBetweenRoundsSeconds !== undefined) {
      planned.restBetweenRoundsSeconds = block.restBetweenRoundsSeconds
    }
    return { type: 'circuit', planned }
  }
  return {
    type: 'intervals',
    planned: {
      cycles: block.cycles,
      phases: block.phases.map((phase) => ({
        type: phase.type,
        durationSeconds: phase.windowSeconds,
        ...(phase.exercise ? { exercise: plannedActivity(execution, phase.exercise, block) } : {}),
      })),
    },
  }
}

function metricNames(execution, key) {
  return (exerciseByKey(execution, key)?.supportedMetrics ?? [])
    .map((metric) => METRIC_EXPORT_KEYS[metric])
    .filter(Boolean)
}

function actualExerciseKey(execution, result) {
  if (result.actualExerciseKey) return result.actualExerciseKey
  if (result.type === 'intervals') {
    const appearance = appearanceForResult(execution, result.blockKey, result.phaseKey)
    const selection = execution.exerciseSelections?.find(
      (item) => item.blockKey === result.blockKey && item.plannedExerciseKey === appearance?.key,
    )
    if (selection) return selection.exerciseKey
    return appearance?.exerciseKey
  }
  return result.plannedExerciseKey
}

function actualResult(execution, result, plannedExerciseKey) {
  if (!result) {
    const unrecordedMetrics = metricNames(execution, plannedExerciseKey)
    return {
      status: 'not_recorded',
      ...(unrecordedMetrics.length ? { unrecordedMetrics } : {}),
    }
  }
  const status =
    result.status === 'skipped'
      ? 'omitted'
      : result.status === 'completed'
        ? 'completed'
        : result.status === 'interrupted'
          ? 'interrupted'
          : 'performed'
  if (status === 'omitted') return { status }

  const key = actualExerciseKey(execution, result)
  const metrics = Object.fromEntries(
    Object.entries(result.actualMetrics ?? {}).filter(([name]) => ACTUAL_METRIC_KEYS.has(name)),
  )
  const unrecordedMetrics = metricNames(execution, key).filter((name) => metrics[name] === undefined)
  const circuitRoundHasDuration =
    result.type === 'circuit' &&
    result.round.kind === 'planned' &&
    (execution.circuitRounds ?? []).some(
      (round) => round.blockKey === result.blockKey && round.roundIndex === result.round.roundIndex,
    )
  return {
    status,
    ...(exerciseName(execution, key) ? { exerciseUsed: exerciseName(execution, key) } : {}),
    ...(Object.keys(metrics).length ? { metrics } : {}),
    ...(unrecordedMetrics.length ? { unrecordedMetrics } : {}),
    ...(result.activeSeconds !== undefined && !circuitRoundHasDuration
      ? { activeSeconds: result.activeSeconds }
      : {}),
    ...(result.windowProgressSeconds !== undefined
      ? { elapsedWindowSeconds: result.windowProgressSeconds }
      : {}),
  }
}

function executionState(units) {
  return units.length && units.every(({ status }) => status === 'performed' || status === 'completed')
    ? 'complete'
    : 'partial'
}

function resultsFor(execution, predicate) {
  return execution.results.filter(predicate)
}

function setsExecution(execution, block) {
  const actualExercises = block.exercises.map((appearance) => {
    const results = resultsFor(
      execution,
      (result) =>
        result.type === 'sets' &&
        result.blockKey === block.key &&
        result.plannedExerciseKey === appearance.key,
    )
    const units = Array.from({ length: appearance.sets }, (_, index) => {
      const set = index + 1
      const result = results.find((item) => item.unit.kind === 'planned' && item.unit.setIndex === set)
      return { set, ...actualResult(execution, result, appearance.exerciseKey) }
    })
    const additional = results
      .filter((result) => result.unit.kind === 'additional')
      .sort((left, right) => left.unit.setIndex - right.unit.setIndex)
      .map((result, index) => ({
        set: result.unit.setIndex,
        kind: 'additional',
        additionalOrdinal: index + 1,
        ...actualResult(execution, result, appearance.exerciseKey),
      }))
    return { exercise: exerciseName(execution, appearance.exerciseKey), units: [...units, ...additional] }
  })
  return { status: executionState(actualExercises.flatMap(({ units }) => units)), exercises: actualExercises }
}

function circuitExecution(execution, block) {
  const results = resultsFor(
    execution,
    (result) => result.type === 'circuit' && result.blockKey === block.key,
  )
  const roundIndexes =
    block.mode === 'rounds'
      ? Array.from({ length: block.rounds }, (_, index) => index + 1)
      : Array.from(
          {
            length: Math.max(
              execution.amrap?.blockKey === block.key ? execution.amrap.rounds.length : 0,
              ...results.map((result) => result.round.roundIndex),
              0,
            ),
          },
          (_, index) => index + 1,
        )
  const plannedUnits = block.exercises.flatMap((appearance) =>
    roundIndexes.map((round) => {
      const kind = block.mode === 'amrap' ? 'amrap' : 'planned'
      const result = results.find(
        (item) =>
          item.plannedExerciseKey === appearance.key &&
          item.round.kind === kind &&
          item.round.roundIndex === round,
      )
      return {
        exercise: exerciseName(execution, appearance.exerciseKey),
        unit: { round },
        ...actualResult(execution, result, appearance.exerciseKey),
      }
    }),
  )
  const additional = results
    .filter((result) => result.round.kind === 'additional')
    .map((result, index) => ({
      exercise: exerciseName(
        execution,
        appearanceForResult(execution, result.blockKey, result.plannedExerciseKey)?.exerciseKey,
      ),
      unit: { round: result.round.roundIndex, kind: 'additional', additionalOrdinal: index + 1 },
      ...actualResult(execution, result, result.plannedExerciseKey),
    }))
  const roundRecords =
    block.mode === 'rounds'
      ? Array.from({ length: block.rounds }, (_, index) => {
          const roundIndex = index + 1
          const record = (execution.circuitRounds ?? []).find(
            (round) => round.blockKey === block.key && round.roundIndex === roundIndex,
          )
          return record
            ? { round: roundIndex, status: 'performed', activeSeconds: record.activeSeconds }
            : { round: roundIndex, status: 'not_recorded' }
        })
      : (execution.amrap?.blockKey === block.key ? execution.amrap.rounds : []).map((round) => ({
          round: round.roundIndex,
          status: 'completed',
        }))
  if (block.mode === 'amrap') {
    const completedRounds = roundRecords.length
    const lastResultRound = Math.max(...results.map((result) => result.round.roundIndex), 0)
    if (lastResultRound > completedRounds) {
      roundRecords.push({ round: lastResultRound, status: 'partial' })
    }
  }
  const unitStatuses = [...plannedUnits, ...additional]
  return {
    status: executionState(unitStatuses),
    ...(roundRecords.length ? { rounds: roundRecords } : {}),
    ...(block.mode === 'amrap' && execution.amrap?.blockKey === block.key
      ? {
          ...(execution.amrap.activeSeconds !== undefined
            ? { activeSeconds: execution.amrap.activeSeconds }
            : {}),
          finishReason: execution.amrap.finishReason ?? 'not_recorded',
        }
      : {}),
    exercises: unitStatuses,
  }
}

function intervalExecution(execution, block) {
  const cycles = Array.from({ length: block.cycles }, (_, index) => index + 1).map((cycle) => ({
    cycle,
    phases: block.phases.map((phase, phaseIndex) => {
      if (phase.type === 'rest') {
        return { phase: phaseIndex + 1, type: 'rest', status: 'not_tracked' }
      }
      const result = execution.results.find(
        (item) =>
          item.type === 'intervals' &&
          item.blockKey === block.key &&
          item.cycleIndex === cycle &&
          item.phaseKey === phase.key,
      )
      return {
        phase: phaseIndex + 1,
        type: 'work',
        ...actualResult(execution, result, phase.exercise.exerciseKey),
        ...(result && result.status !== 'skipped' && result.activeSeconds === undefined
          ? { activeSecondsStatus: 'not_recorded' }
          : {}),
      }
    }),
  }))
  const workUnits = cycles.flatMap(({ phases }) => phases.filter(({ type }) => type === 'work'))
  return { status: executionState(workUnits), cycles }
}

function executionBlock(execution, block) {
  if (block.type === 'sets') return setsExecution(execution, block)
  if (block.type === 'circuit') return circuitExecution(execution, block)
  return intervalExecution(execution, block)
}

/** Creates a sports-only document from a completed execution without changing it. */
export function createWorkoutSessionExport(execution, context = {}) {
  const plannedDate = context.sessionDate ?? execution.snapshot.session.date
  const session = {
    ...(context.sessionName ? { name: context.sessionName } : {}),
    ...(plannedDate ? { plannedDate } : {}),
    startedAt: execution.startedAt,
    finishedAt: execution.finishedAt,
  }
  return {
    format: 'trakia.completed-session',
    version: 1,
    session,
    blocks: execution.snapshot.session.blocks.map((block) => ({
      ...plannedBlock(execution, block),
      execution: executionBlock(execution, block),
    })),
  }
}

function safeFilenamePart(value) {
  const normalized = value
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return normalized || 'sesion'
}

export function workoutSessionFilename(sessionName, finishedAt) {
  const date = finishedAt && /^\d{4}-\d{2}-\d{2}/.test(finishedAt) ? finishedAt.slice(0, 10) : 'sin-fecha'
  return `${safeFilenamePart(sessionName)}-${date}.json`
}

/** Initiates a browser download and throws if document/blob setup or click fails. */
export function downloadWorkoutSessionJson(execution, context = {}) {
  const documentValue = createWorkoutSessionExport(execution, context)
  const json = JSON.stringify(documentValue, null, 2)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  let link
  try {
    link = globalThis.document.createElement('a')
    link.href = url
    link.download = workoutSessionFilename(
      context.sessionName,
      context.sessionDate ?? execution.snapshot.session.date ?? execution.finishedAt,
    )
    link.hidden = true
    globalThis.document.body.append(link)
    link.click()
  } catch (error) {
    URL.revokeObjectURL(url)
    link?.remove()
    throw error
  }
  link.remove()
  globalThis.window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
