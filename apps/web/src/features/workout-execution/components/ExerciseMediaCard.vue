<script setup lang="ts">
import type {
  ExerciseCategory,
  ExerciseEnrichmentResponse,
  ExerciseExternalReference,
} from '@trakia/contracts'
import { computed } from 'vue'
import { resolveExerciseMedia } from '../exercise-media.js'
import ExerciseMediaImage from './ExerciseMediaImage.vue'

export type ExerciseMediaInfoTrigger = {
  tagName: string
  isConnected: boolean
  focus: (options: { preventScroll: true }) => void
  scrollIntoView: (options: { behavior: 'auto' | 'smooth'; block: 'center' }) => void
}

const props = withDefaults(
  defineProps<{
    exerciseKey: string
    name: string
    category: ExerciseCategory
    targets?: string[]
    externalReferences?: ExerciseExternalReference[]
    enrichment?: ExerciseEnrichmentResponse
    loading?: boolean
    selected?: boolean
    primary?: boolean
    displayOnly?: boolean
    compact?: boolean
  }>(),
  {
    targets: () => [],
    externalReferences: () => [],
    enrichment: undefined,
    loading: false,
    selected: false,
    primary: false,
    displayOnly: false,
    compact: false,
  },
)

const emit = defineEmits<{
  select: [exerciseKey: string]
  info: [input: { exerciseKey: string; trigger: ExerciseMediaInfoTrigger }]
}>()

const media = computed(() => resolveExerciseMedia(props.enrichment, props.externalReferences))
const cardLabel = computed(
  () =>
    `${props.selected ? 'Seleccionado: ' : 'Seleccionar '}${props.name}${props.primary ? ', principal' : ''}`,
)

function openInfo(event: { currentTarget: unknown }) {
  const trigger = event.currentTarget as ExerciseMediaInfoTrigger
  if (trigger.tagName === 'BUTTON') emit('info', { exerciseKey: props.exerciseKey, trigger })
}
</script>

<template>
  <article
    class="exercise-media-card"
    :class="{ 'is-selected': selected, 'is-display-only': displayOnly, 'is-compact': compact }"
  >
    <button
      v-if="!displayOnly"
      class="exercise-media-card__select"
      type="button"
      :aria-label="cardLabel"
      :aria-pressed="selected"
      @click="emit('select', exerciseKey)"
    >
      <ExerciseMediaImage
        :category="category"
        :src="media?.src"
        :kind="media?.kind"
        :video-id="media?.kind === 'youtube' ? media.videoId : undefined"
        :alt="media?.kind === 'wger' ? `Imagen de ${name}` : ''"
        :loading="loading"
      />
      <span class="exercise-media-card__indicator" aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none"><path d="m3 8 3 3 7-7" /></svg>
      </span>
      <span class="exercise-media-card__copy">
        <span class="exercise-media-card__name"
          >{{ name }}<span v-if="primary" class="exercise-media-card__primary">Principal</span></span
        >
        <span v-if="targets.length" class="exercise-media-card__targets" aria-label="Objetivos deportivos">
          <span
            v-for="(target, index) in targets"
            :key="`${target}-${index}`"
            class="exercise-media-card__target"
            >{{ target }}</span
          >
        </span>
      </span>
    </button>
    <div v-else class="exercise-media-card__display">
      <ExerciseMediaImage
        :category="category"
        :src="media?.src"
        :kind="media?.kind"
        :video-id="media?.kind === 'youtube' ? media.videoId : undefined"
        :alt="media?.kind === 'wger' ? `Imagen de ${name}` : ''"
        :loading="loading"
        compact
      />
      <span class="exercise-media-card__copy">
        <span class="exercise-media-card__name">{{ name }}</span>
        <span v-if="targets.length" class="exercise-media-card__targets" aria-label="Objetivos deportivos">
          <span
            v-for="(target, index) in targets"
            :key="`${target}-${index}`"
            class="exercise-media-card__target"
            >{{ target }}</span
          >
        </span>
      </span>
    </div>
    <button
      class="exercise-media-card__info"
      type="button"
      :aria-label="`Información multimedia de ${name}`"
      @click.stop="openInfo"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5m0-8h.01" />
      </svg>
    </button>
  </article>
</template>

<style scoped>
.exercise-media-card {
  position: relative;
  display: flex;
  min-width: 0;
  height: 100%;
  overflow: hidden;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: var(--trakia-radius-surface, 12px);
  background: #111313;
  transition:
    border-color 150ms ease,
    background-color 150ms ease;
}
.exercise-media-card.is-selected {
  border-color: var(--trakia-primary, #fe271f);
  background: #171312;
}
.exercise-media-card.is-display-only {
  height: auto;
  min-height: 94px;
  align-items: stretch;
}
.exercise-media-card__display {
  display: flex;
  width: 100%;
  min-width: 0;
  align-items: center;
}
.exercise-media-card.is-display-only :deep(.exercise-media-image) {
  width: 108px;
  height: 92px;
  flex: 0 0 108px;
  aspect-ratio: auto;
  border-right: 1px solid var(--trakia-border, #303434);
  border-bottom: 0;
}
.exercise-media-card.is-display-only .exercise-media-card__copy {
  flex: 1;
  padding: 10px 4px 10px 12px;
}
.exercise-media-card.is-display-only .exercise-media-card__name {
  font-size: 15px;
  line-height: 1.35;
}
.exercise-media-card.is-display-only .exercise-media-card__info {
  position: static;
  flex: 0 0 48px;
  margin-right: 4px;
}
.exercise-media-card.is-display-only.is-compact {
  min-height: 60px;
}
.exercise-media-card.is-display-only.is-compact :deep(.exercise-media-image) {
  width: 52px;
  height: 46px;
  flex-basis: 52px;
}
.exercise-media-card.is-display-only.is-compact .exercise-media-card__copy {
  padding: 8px;
}
.exercise-media-card.is-display-only.is-compact .exercise-media-card__name {
  font-size: 13px;
}
.exercise-media-card.is-display-only.is-compact .exercise-media-card__info {
  flex-basis: 44px;
  width: 44px;
  height: 44px;
  margin-right: 4px;
}
.exercise-media-card:focus-within {
  outline: 2px solid var(--trakia-focus, #fe514a);
  outline-offset: 2px;
}
.exercise-media-card__select {
  position: relative;
  display: flex;
  width: 100%;
  min-width: 0;
  flex-direction: column;
  align-items: stretch;
  border: 0;
  padding: 0 0 8px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.exercise-media-card__copy {
  display: block;
  min-width: 0;
  padding: 8px 52px 8px 10px;
}
.exercise-media-card__name {
  display: block;
  font-size: 13px;
  line-height: 1.25;
  font-weight: 650;
  overflow-wrap: break-word;
  word-break: normal;
  hyphens: manual;
}
.exercise-media-card__primary {
  display: inline-flex;
  margin-left: 5px;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: 999px;
  padding: 1px 6px;
  color: var(--trakia-foreground-secondary, #b2b3ae);
  font-size: 11px;
  font-weight: 600;
  vertical-align: 1px;
}
.exercise-media-card__targets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}
.exercise-media-card__target {
  display: inline-flex;
  min-height: 22px;
  align-items: center;
  border-radius: 999px;
  padding: 2px 7px;
  background: color-mix(in srgb, var(--trakia-exercise, #8be9fd) 18%, var(--trakia-surface-raised, #1c1f1f));
  color: var(--trakia-exercise, #8be9fd);
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
}
.exercise-media-card__indicator {
  position: absolute;
  top: 5px;
  right: 5px;
  z-index: 1;
  display: grid;
  width: 20px;
  height: 20px;
  place-items: center;
  border: 1px solid #898c89;
  border-radius: 50%;
  background: #111b;
  color: transparent;
}
.exercise-media-card__indicator svg {
  width: 13px;
  height: 13px;
  stroke: currentColor;
  stroke-width: 2;
}
.is-selected .exercise-media-card__indicator {
  border-color: var(--trakia-primary, #fe271f);
  background: #c81f19;
  color: white;
}
.exercise-media-card__info {
  position: absolute;
  right: 5px;
  bottom: 5px;
  z-index: 2;
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--trakia-foreground, #f4f1eb);
  cursor: pointer;
}
.exercise-media-card__info:hover {
  background: var(--trakia-surface-raised, #1c1f1f);
  color: var(--trakia-exercise, #8be9fd);
}
.exercise-media-card__info:focus-visible {
  outline: 2px solid var(--trakia-focus, #fe514a);
  outline-offset: 1px;
}
.exercise-media-card__info svg {
  width: 18px;
  height: 18px;
}
@media (max-width: 390px) {
  .exercise-media-card__copy {
    padding-left: 8px;
  }
  .exercise-media-card__name {
    font-size: 12px;
  }
  .exercise-media-card__target {
    padding-inline: 6px;
    font-size: 9px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .exercise-media-card {
    transition: none;
  }
}
</style>
