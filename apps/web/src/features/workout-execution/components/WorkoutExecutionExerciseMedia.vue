<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue'
import type { WorkoutExecution } from '@trakia/contracts'
import ExerciseMediaCard, { type ExerciseMediaInfoTrigger } from './ExerciseMediaCard.vue'
import ExerciseMediaDetail from './ExerciseMediaDetail.vue'
import { useExecutionExerciseEnrichment } from '../useExerciseEnrichment'

type SnapshotExercise = WorkoutExecution['snapshot']['exercises'][number]

const props = withDefaults(
  defineProps<{
    executionId: string
    exercise: SnapshotExercise
    targets?: string[]
    compact?: boolean
  }>(),
  { targets: () => [], compact: false },
)

const infoOpen = shallowRef(false)
const infoTrigger = shallowRef<ExerciseMediaInfoTrigger | null>(null)
const detail = useTemplateRef<InstanceType<typeof ExerciseMediaDetail>>('detail')
const hasWgerReference = computed(() =>
  props.exercise.externalReferences?.some((reference) => reference.provider === 'wger'),
)
const enrichment = useExecutionExerciseEnrichment(
  computed(() => props.executionId),
  computed(() => (hasWgerReference.value ? props.exercise.key : undefined)),
)

function scrollBehavior(): 'auto' | 'smooth' {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

async function openInfo(input: { exerciseKey: string; trigger: ExerciseMediaInfoTrigger }) {
  if (input.exerciseKey !== props.exercise.key) return
  infoTrigger.value = input.trigger
  infoOpen.value = true
  await nextTick()
  detail.value?.scrollToHeader(scrollBehavior())
}

async function closeInfo() {
  const trigger = infoTrigger.value
  infoOpen.value = false
  infoTrigger.value = null
  await nextTick()
  if (!trigger?.isConnected) return
  trigger.focus({ preventScroll: true })
  trigger.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
}
</script>

<template>
  <div class="space-y-3">
    <ExerciseMediaCard
      :exercise-key="exercise.key"
      :name="exercise.name"
      :category="exercise.category"
      :targets="targets"
      :external-references="exercise.externalReferences"
      :enrichment="enrichment.data.value"
      :loading="enrichment.isPending.value"
      display-only
      :compact="compact"
      @info="openInfo"
    />
    <ExerciseMediaDetail
      v-if="infoOpen"
      ref="detail"
      :name="exercise.name"
      :category="exercise.category"
      :external-references="exercise.externalReferences"
      :enrichment="enrichment.data.value"
      @close="closeInfo"
    />
  </div>
</template>
