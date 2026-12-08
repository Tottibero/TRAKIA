import { computed, ref, shallowRef } from 'vue'
import {
  type CircuitResult,
  type WorkoutExecution,
  type WorkoutExecutionAmrapRequest,
  type WorkoutExecutionAmrapResponse,
  type WorkoutExecutionCloseRequest,
  type WorkoutExecutionCloseResponse,
  type WorkoutExecutionOpenResponse,
  type WorkoutExecutionPauseResponse,
  type WorkoutExecutionExerciseSelectionsRequest,
  type WorkoutExecutionExerciseSelectionsResponse,
  type PlannedBlock,
} from '@trakia/contracts'
import { resolveAmrapRoundTargets } from './amrap-round-targets.ts'
import { blockHasAlternatives, blockSelectionConfirmed, selectedExerciseKey } from './exercise-selection.ts'

export function onlineAmrapExecutionLocation(executionId: string, requestId?: string, blockKey?: string) {
  return {
    name: 'workout-execution',
    params: { executionId },
    query: { flow: 'online-amrap', ...(requestId ? { requestId } : {}), ...(blockKey ? { blockKey } : {}) },
  } as const
}

export function createOnlineAmrapFlow(
  executionId: string,
  dependencies: {
    getOpen: () => Promise<WorkoutExecutionOpenResponse>
    getByRequest?: (requestId: string) => Promise<{ execution: WorkoutExecution }>
    transition: (id: string, input: WorkoutExecutionAmrapRequest) => Promise<WorkoutExecutionAmrapResponse>
    pause: (id: string) => Promise<WorkoutExecutionPauseResponse>
    resume: (id: string, input: { pauseStartedAt: string }) => Promise<WorkoutExecutionPauseResponse>
    close: (id: string, input?: WorkoutExecutionCloseRequest) => Promise<WorkoutExecutionCloseResponse>
    updateExerciseSelections?: (
      id: string,
      input: WorkoutExecutionExerciseSelectionsRequest,
    ) => Promise<WorkoutExecutionExerciseSelectionsResponse>
    onExecutionChanged?: () => void
  },
  requestId?: string,
  blockKey?: string,
) {
  const execution = shallowRef<WorkoutExecution | null>(null)
  const isLoading = ref(true)
  const isBusy = ref(false)
  const isPausing = ref(false)
  const isClosing = ref(false)
  const isSavingResults = ref(false)
  const isReconcilingRounds = ref(false)
  const isSavingSelection = ref(false)
  const pendingRoundIndex = ref<number | null>(null)
  const finalizationPendingClose = ref(false)
  const isOnline = ref(typeof navigator === 'undefined' ? false : Boolean(navigator.onLine))
  const errorMessage = ref<string | null>(null)
  const clockNow = ref(Date.now())
  const partialError = ref<string | null>(null)
  const roundError = ref<string | null>(null)
  const reconciliationError = ref<string | null>(null)
  const selectionError = ref<string | null>(null)
  let transitionInFlight = false
  let deadline: number | undefined

  const block = computed(
    () =>
      execution.value?.snapshot.session.blocks.find(
        (candidate): candidate is Extract<typeof candidate, { type: 'circuit'; mode: 'amrap' }> =>
          candidate.type === 'circuit' &&
          candidate.mode === 'amrap' &&
          (!blockKey || candidate.key === blockKey),
      ) ?? null,
  )
  const amrap = computed(() => {
    const state = execution.value?.amrap
    return state?.blockKey === block.value?.key ? state : null
  })
  const entries = computed(() => {
    const exec = execution.value
    const currentBlock = block.value
    if (!exec || !currentBlock) return []
    return currentBlock.exercises.map((appearance) => {
      const actualExerciseKey = selectedExerciseKey(exec, currentBlock.key, appearance)
      const exercise = exec.snapshot.exercises.find(({ key }) => key === actualExerciseKey)!
      const alternativeKey = appearance.alternatives?.find(
        ({ exerciseKey }) => exerciseKey === actualExerciseKey,
      )?.key
      const targets = resolveAmrapRoundTargets(
        appearance,
        exercise.supportedMetrics,
        (amrap.value?.rounds.length ?? 0) + 1,
        alternativeKey,
      )
      return { appearance, exercise, targets }
    })
  })
  const needsInitialSelection = computed(() => {
    const exec = execution.value
    const currentBlock = block.value
    return Boolean(
      exec &&
      currentBlock &&
      !amrap.value &&
      blockHasAlternatives(exec, currentBlock.key) &&
      !blockSelectionConfirmed(exec, currentBlock.key),
    )
  })
  const activeSeconds = computed(() => {
    const state = amrap.value
    const currentBlock = block.value
    if (!state || !currentBlock) return 0
    if (state.activeSeconds !== undefined) return state.activeSeconds
    return effectiveElapsed(state.startedAt, execution.value?.pauses ?? [], clockNow.value)
  })
  const remainingSeconds = computed(() =>
    Math.max(0, (block.value?.maxDurationSeconds ?? 0) - activeSeconds.value),
  )
  const timerDisplay = computed(() => {
    const remaining = Math.ceil(remainingSeconds.value)
    return `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`
  })
  const isPaused = computed(() => execution.value?.status === 'paused')
  const isClosed = computed(() => execution.value?.status === 'completed')
  const isFinished = computed(() => Boolean(amrap.value?.finishedAt))
  const isExpired = computed(() => amrap.value?.finishReason === 'time_limit')
  const isEarlyFinish = computed(() => amrap.value?.finishReason === 'early')
  const isRunning = computed(() => Boolean(amrap.value && !amrap.value.finishedAt))
  const unreconciledRoundIndexes = computed(() => {
    const currentExecution = execution.value
    const currentBlock = block.value
    const state = amrap.value
    if (!currentExecution || !currentBlock || !state) return []
    return state.rounds
      .filter(({ roundIndex }) =>
        currentBlock.exercises.some(
          ({ key }) =>
            !currentExecution.results.some(
              (result) =>
                result.type === 'circuit' &&
                result.blockKey === currentBlock.key &&
                result.plannedExerciseKey === key &&
                result.round.kind === 'amrap' &&
                result.round.roundIndex === roundIndex &&
                (result.status === 'performed' || result.status === 'skipped'),
            ),
        ),
      )
      .map(({ roundIndex }) => roundIndex)
  })
  const canStart = computed(() =>
    Boolean(
      block.value &&
      !amrap.value &&
      !needsInitialSelection.value &&
      execution.value?.status === 'in_progress' &&
      isOnline.value &&
      !isBusy.value,
    ),
  )
  const canCompleteRound = computed(() =>
    Boolean(
      isRunning.value &&
      !isPaused.value &&
      (remainingSeconds.value > 0 || pendingRoundIndex.value !== null) &&
      isOnline.value &&
      !isBusy.value,
    ),
  )
  // Metric review is optional. Its local drafts must not prevent the user from
  // finishing an already completed AMRAP.
  const canClose = computed(
    () => isFinished.value && pendingRoundIndex.value === null && unreconciledRoundIndexes.value.length === 0,
  )
  const canFinalize = computed(
    () =>
      isFinished.value &&
      pendingRoundIndex.value === null &&
      isOnline.value &&
      !isReconcilingRounds.value &&
      !isSavingResults.value &&
      !isClosing.value,
  )
  const canRetryPendingRound = computed(
    () => pendingRoundIndex.value !== null && isOnline.value && !isBusy.value,
  )
  const canFinish = computed(() => Boolean(isRunning.value && !isBusy.value && isOnline.value))

  function setOnline(value: boolean) {
    isOnline.value = value
  }

  function updateResult(result: CircuitResult) {
    const current = execution.value
    if (!current) return
    execution.value = {
      ...current,
      results: [...current.results.filter(({ id }) => id !== result.id), result],
    }
  }

  function tick() {
    clockNow.value = Date.now()
  }

  async function getLatestExecution(): Promise<WorkoutExecution | null> {
    const open = await dependencies.getOpen()
    if (open.state === 'open') return open.execution.execution
    if (requestId && dependencies.getByRequest) return (await dependencies.getByRequest(requestId)).execution
    return null
  }

  function reconcilePendingRound(current: WorkoutExecution | null) {
    const pendingIndex = pendingRoundIndex.value
    if (pendingIndex === null || !current?.amrap || current.amrap.blockKey !== block.value?.key) return
    if (current.amrap.rounds.some(({ roundIndex }) => roundIndex === pendingIndex)) {
      pendingRoundIndex.value = null
      roundError.value = null
    } else if (current.amrap.finishedAt) {
      pendingRoundIndex.value = null
      roundError.value = 'El tiempo terminó antes de confirmar esa ronda.'
    }
  }

  async function recover() {
    isLoading.value = true
    errorMessage.value = null
    try {
      const restored = await getLatestExecution()
      execution.value = restored
      reconcilePendingRound(restored)
      await reconcileConfirmedRounds()
      tick()
      scheduleDeadline()
    } catch {
      errorMessage.value = 'No se pudo recuperar el AMRAP. Comprueba la conexión e inténtalo de nuevo.'
    } finally {
      isLoading.value = false
    }
  }

  async function start() {
    const currentBlock = block.value
    if (!currentBlock || !canStart.value) return
    await perform({ blockKey: currentBlock.key, action: 'start' })
  }

  async function confirmSelections(selections: WorkoutExecutionExerciseSelectionsRequest['selections']) {
    const exec = execution.value
    const currentBlock = block.value
    if (
      !exec ||
      !currentBlock ||
      amrap.value ||
      !dependencies.updateExerciseSelections ||
      isSavingSelection.value ||
      !isOnline.value
    )
      return false
    isSavingSelection.value = true
    selectionError.value = null
    try {
      const response = await dependencies.updateExerciseSelections(exec.id, {
        blockKey: currentBlock.key,
        selections,
      })
      if (response.executionId !== exec.id || response.blockKey !== currentBlock.key)
        throw new Error('Selection confirmation mismatch')
      execution.value = { ...exec, exerciseSelections: response.exerciseSelections }
      dependencies.onExecutionChanged?.()
      return true
    } catch {
      selectionError.value = 'No se confirmaron los ejercicios. Vuelve a intentarlo.'
      return false
    } finally {
      isSavingSelection.value = false
    }
  }

  async function completeRound() {
    const currentBlock = block.value
    if (!currentBlock || !canCompleteRound.value) return
    const roundIndex = pendingRoundIndex.value ?? (amrap.value?.rounds.length ?? 0) + 1
    pendingRoundIndex.value = roundIndex
    roundError.value = null
    await perform({
      blockKey: currentBlock.key,
      action: 'completeRound',
      roundIndex,
    })
  }

  async function retryPendingRound() {
    const currentBlock = block.value
    const roundIndex = pendingRoundIndex.value
    if (!currentBlock || roundIndex === null || !canRetryPendingRound.value) return
    roundError.value = null
    await perform({ blockKey: currentBlock.key, action: 'completeRound', roundIndex })
  }

  async function finish() {
    const currentBlock = block.value
    if (!currentBlock || !canFinish.value) return
    await perform({ blockKey: currentBlock.key, action: 'finish' })
    if (isFinished.value) await reconcileConfirmedRounds()
  }

  async function reconcileConfirmedRounds(): Promise<boolean> {
    const initial = execution.value
    const currentBlock = block.value
    if (!initial || !currentBlock || !amrap.value?.finishedAt) return true
    if (unreconciledRoundIndexes.value.length === 0) {
      reconciliationError.value = null
      return true
    }
    if (!isOnline.value || isReconcilingRounds.value) return false

    isReconcilingRounds.value = true
    reconciliationError.value = null
    try {
      for (const roundIndex of [...unreconciledRoundIndexes.value]) {
        const response = await dependencies.transition(initial.id, {
          blockKey: currentBlock.key,
          action: 'saveFinalRound',
          roundIndex,
          performedExerciseKeys: currentBlock.exercises.map(({ key }) => key),
        })
        execution.value = response.execution
        dependencies.onExecutionChanged?.()
      }
    } catch {
      try {
        const restored = await getLatestExecution()
        if (restored) execution.value = restored
      } catch {
        // Keep the latest server-confirmed execution for an idempotent retry.
      }
    } finally {
      isReconcilingRounds.value = false
    }

    const reconciled = unreconciledRoundIndexes.value.length === 0
    reconciliationError.value = reconciled
      ? null
      : 'No se pudieron recuperar todas las rondas completas. Vuelve a intentarlo.'
    return reconciled
  }

  async function perform(input: WorkoutExecutionAmrapRequest) {
    if (transitionInFlight || !isOnline.value) return
    transitionInFlight = true
    isBusy.value = true
    errorMessage.value = null
    try {
      execution.value = (await dependencies.transition(executionId, input)).execution
      tick()
      reconcilePendingRound(execution.value)
      dependencies.onExecutionChanged?.()
    } catch {
      if (input.action === 'completeRound') {
        pendingRoundIndex.value = input.roundIndex
        roundError.value = 'No se confirmó la ronda. Puedes reintentar.'
      } else {
        errorMessage.value = 'No se pudo guardar el cambio. Se volverá a consultar el estado.'
      }
      try {
        const restored = await getLatestExecution()
        if (restored) {
          execution.value = restored
          reconcilePendingRound(restored)
        }
      } catch {
        // Keep the last server-confirmed state visible until recovery succeeds.
      }
    } finally {
      transitionInFlight = false
      isBusy.value = false
      scheduleDeadline()
    }
  }

  async function saveFinalRound(performedExerciseKeys: string[]): Promise<boolean> {
    const currentBlock = block.value
    const exec = execution.value
    if (
      !currentBlock ||
      !exec ||
      !isFinished.value ||
      isSavingResults.value ||
      !isOnline.value ||
      pendingRoundIndex.value !== null
    )
      return false
    const selectedKeys = [...new Set(performedExerciseKeys)]
    if (selectedKeys.length === 0) return true
    const roundIndex = (amrap.value?.rounds.length ?? 0) + 1
    isSavingResults.value = true
    partialError.value = null
    try {
      const response = await dependencies.transition(exec.id, {
        blockKey: currentBlock.key,
        action: 'saveFinalRound',
        roundIndex,
        performedExerciseKeys: selectedKeys,
      })
      execution.value = response.execution
      reconcilePendingRound(response.execution)
      dependencies.onExecutionChanged?.()
      return finalRoundPersisted(response.execution, currentBlock, roundIndex, selectedKeys)
    } catch {
      partialError.value = 'No se guardaron los resultados. Comprueba la conexión e inténtalo de nuevo.'
      try {
        const restored = await getLatestExecution()
        if (restored) {
          execution.value = restored
          if (finalRoundPersisted(restored, currentBlock, roundIndex, selectedKeys)) {
            partialError.value = null
            dependencies.onExecutionChanged?.()
            return true
          }
        }
      } catch {
        // Keep the last server-confirmed state visible until recovery succeeds.
      }
      return false
    } finally {
      isSavingResults.value = false
    }
  }

  async function pause() {
    const exec = execution.value
    if (!exec || !isRunning.value || isPaused.value || isPausing.value || !isOnline.value) return
    isPausing.value = true
    try {
      execution.value = (await dependencies.pause(exec.id)).execution
      clearDeadline()
    } catch {
      errorMessage.value = 'No se pudo pausar el AMRAP. Vuelve a intentarlo.'
    } finally {
      isPausing.value = false
    }
  }

  async function resume() {
    const exec = execution.value
    const pause = exec?.pauses.at(-1)
    if (!exec || !pause || isPausing.value || !isOnline.value) return
    isPausing.value = true
    try {
      execution.value = (await dependencies.resume(exec.id, { pauseStartedAt: pause.startedAt })).execution
      tick()
    } catch {
      errorMessage.value = 'No se pudo reanudar el AMRAP. Vuelve a intentarlo.'
    } finally {
      isPausing.value = false
      scheduleDeadline()
    }
  }

  async function close(): Promise<boolean> {
    const exec = execution.value
    if (!exec || !canClose.value || isClosing.value || !isOnline.value) return false
    isClosing.value = true
    try {
      execution.value = (await dependencies.close(exec.id)).execution
      dependencies.onExecutionChanged?.()
      return true
    } catch {
      errorMessage.value = 'No se pudo cerrar la sesión. Comprueba la conexión e inténtalo de nuevo.'
      return false
    } finally {
      isClosing.value = false
    }
  }

  async function finalize(performedExerciseKeys: string[]): Promise<boolean> {
    if (isClosed.value) return true
    if (!finalizationPendingClose.value) {
      if (!canFinalize.value || !(await reconcileConfirmedRounds())) return false
      if (!(await saveFinalRound(performedExerciseKeys))) return false
      finalizationPendingClose.value = true
    }
    const closed = await close()
    if (closed) finalizationPendingClose.value = false
    return closed
  }

  function scheduleDeadline() {
    clearDeadline()
    if (
      typeof window === 'undefined' ||
      !isRunning.value ||
      isPaused.value ||
      !isOnline.value ||
      isClosed.value
    )
      return
    deadline = window.setTimeout(() => void finish(), Math.max(1000, remainingSeconds.value * 1000 + 100))
  }

  function clearDeadline() {
    if (deadline !== undefined && typeof window !== 'undefined') window.clearTimeout(deadline)
    deadline = undefined
  }

  return {
    execution,
    block,
    amrap,
    entries,
    activeSeconds,
    remainingSeconds,
    timerDisplay,
    isLoading,
    isBusy,
    isPausing,
    isClosing,
    isSavingResults,
    isReconcilingRounds,
    isSavingSelection,
    isOnline,
    errorMessage,
    partialError,
    roundError,
    reconciliationError,
    pendingRoundIndex,
    selectionError,
    isPaused,
    isClosed,
    isFinished,
    isExpired,
    isEarlyFinish,
    isRunning,
    canStart,
    needsInitialSelection,
    canCompleteRound,
    canRetryPendingRound,
    canClose,
    canFinalize,
    canFinish,
    setOnline,
    updateResult,
    tick,
    recover,
    start,
    confirmSelections,
    completeRound,
    retryPendingRound,
    finish,
    saveFinalRound,
    pause,
    resume,
    close,
    finalize,
    clearDeadline,
  }
}

function finalRoundPersisted(
  execution: WorkoutExecution,
  block: Extract<PlannedBlock, { type: 'circuit'; mode: 'amrap' }>,
  roundIndex: number,
  selectedKeys: string[],
): boolean {
  const saved = new Set(
    execution.results.flatMap((result) =>
      result.type === 'circuit' &&
      result.blockKey === block.key &&
      result.round.kind === 'amrap' &&
      result.round.roundIndex === roundIndex &&
      result.status === 'performed'
        ? [result.plannedExerciseKey]
        : [],
    ),
  )
  if (!selectedKeys.every((key) => saved.has(key))) return false
  return (
    selectedKeys.length !== block.exercises.length ||
    Boolean(execution.amrap?.rounds.some(({ roundIndex: savedIndex }) => savedIndex === roundIndex))
  )
}

function effectiveElapsed(
  startedAt: string,
  pauses: Array<{ startedAt: string; finishedAt?: string }>,
  now: number,
) {
  const start = Date.parse(startedAt)
  const pausedMilliseconds = pauses.reduce((total, pause) => {
    const pauseStart = Math.max(start, Date.parse(pause.startedAt))
    const pauseEnd = Math.min(now, pause.finishedAt ? Date.parse(pause.finishedAt) : now)
    return total + Math.max(0, pauseEnd - pauseStart)
  }, 0)
  return Math.max(0, (now - start - pausedMilliseconds) / 1000)
}
